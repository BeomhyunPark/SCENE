package app.scene.event.notice;

import static app.scene.event.notice.NoticeFixture.write;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.ai.credit.AiCredits;
import app.scene.event.notice.NoticeFixture.Operator;
import app.scene.event.notice.NoticeFixture.World;
import app.scene.event.notice.NoticePolishHttpIT.FakeModel;
import app.scene.event.notice.polish.PolishModel;
import app.scene.support.MovableClock;
import app.scene.support.PostgresTestcontainer;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.json.JsonMapper;

/**
 * AI credits (#857) through the notice polish button, with a fake model that reports tokens: the
 * monthly pool stops the next call before the model, the pool is full again on the space's billing
 * day in Seoul (the 1st here unless a test sets another), a new space takes the day it is created,
 * concurrent charges all count, a space may have its own limit, and who may read what is left.
 */
@SpringBootTest(
    properties = {
      "scene.ai.anthropic-api-key=test-key-not-real",
      "scene.ai.model=claude-opus-5-5",
      "scene.ai.event-daily-limit=100",
      "scene.ai.space-daily-limit=100",
      "scene.ai.credits.monthly-limit=10",
      "scene.ai.credits.rates[claude-opus-5-5].input=1000",
      "scene.ai.credits.rates[claude-opus-5-5].output=5000"
    })
@Import({PostgresTestcontainer.class, NoticePolishHttpIT.Fake.class, MovableClock.Config.class})
class AiCreditsHttpIT {

  /** 2026-12-31 23:30 in Seoul. */
  static final Instant NEW_YEARS_EVE = Instant.parse("2026-12-31T14:30:00Z");

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;
  @Autowired FakeModel model;
  @Autowired MovableClock clock;
  @Autowired AiCredits credits;

  NoticeFixture f;
  World w;

  @BeforeEach
  void setUp() throws Exception {
    clock.now = NEW_YEARS_EVE;
    model.reset();
    f = new NoticeFixture(context, jdbc, json);
    w = f.world();
    billingDay(w, 1);
  }

  void billingDay(World world, Integer day) {
    jdbc.update("UPDATE spaces SET billing_day = ? WHERE id = ?", day, world.spaceId);
  }

  @AfterEach
  void tearDown() {
    clock.now = null;
  }

  ResultActions polish() throws Exception {
    return f.mvc.perform(
        write(post(w.path("/notice-polish")), w.owner.session()).content("{\"body\":\"본문\"}"));
  }

  @Test
  void callsAreChargedByTokensAndTheNextCallStopsBeforeTheModelWhenNothingIsLeft()
      throws Exception {
    // 2,000 in (2) + 1,000 out (5) = 7 credits.
    model.answer = r -> new PolishModel.Reply("제목", "본문", "공유", 2000, 1000);
    polish().andExpect(status().isOk());
    assertThat(balance(w.owner).get("used").asLong()).isEqualTo(7);
    assertThat(balance(w.owner).get("remaining").asLong()).isEqualTo(3);

    // 3 left: the call goes out (the pool is checked before, the cost known after) and ends at 14.
    polish().andExpect(status().isOk());
    assertThat(balance(w.owner).get("used").asLong()).isEqualTo(14);
    assertThat(balance(w.owner).get("remaining").asLong()).isZero();

    polish()
        .andExpect(status().isTooManyRequests())
        .andExpect(jsonPath("$.code").value("AI_CREDITS_EXHAUSTED"))
        .andExpect(jsonPath("$.limit").value(10))
        .andExpect(jsonPath("$.resetsOn").value("2027-01-01"));
    assertThat(model.requests).hasSize(2);
    // The refused call did not take one of the day's calls either.
    assertThat(
            jdbc.queryForObject(
                "SELECT calls FROM ai_daily_calls WHERE scope = 'EVENT' AND scope_id = ?",
                Integer.class,
                w.eventId))
        .isEqualTo(2);
    // One usage row per answered call: feature, model and tokens, no text.
    assertThat(
            jdbc.queryForList(
                "SELECT feature, model, input_tokens, output_tokens, credits FROM ai_usage"
                    + " WHERE space_id = ? ORDER BY seq",
                w.spaceId))
        .hasSize(2)
        .first()
        .satisfies(
            row -> {
              assertThat(row.get("feature")).isEqualTo("NOTICE_POLISH");
              assertThat(row.get("model")).isEqualTo("claude-opus-5-5");
              assertThat(row.get("input_tokens")).isEqualTo(2000L);
              assertThat(row.get("credits")).isEqualTo(7L);
            });
  }

  @Test
  void aReplyThatIsNotUsedIsStillCharged() throws Exception {
    model.answer = r -> new PolishModel.Reply("", "", "", 1000, 0);
    polish().andExpect(status().isBadGateway());
    assertThat(balance(w.owner).get("used").asLong()).isEqualTo(1);
  }

  @Test
  void thePoolIsFullAgainOnTheFirstInSeoul() throws Exception {
    model.answer = r -> new PolishModel.Reply("제목", "본문", "공유", 0, 2000);
    polish().andExpect(status().isOk());
    polish().andExpect(status().isTooManyRequests());
    assertThat(balance(w.owner).get("resetsOn").asString()).isEqualTo("2027-01-01");

    // 15:00 UTC on the 31st is midnight on the 1st in Seoul.
    clock.now = Instant.parse("2026-12-31T15:00:00Z");
    var january = balance(w.owner);
    assertThat(january.get("used").asLong()).isZero();
    assertThat(january.get("remaining").asLong()).isEqualTo(10);
    assertThat(january.get("resetsOn").asString()).isEqualTo("2027-02-01");
    polish().andExpect(status().isOk());
    assertThat(
            jdbc.queryForList(
                "SELECT month::text FROM ai_credit_months WHERE space_id = ? ORDER BY month",
                String.class,
                w.spaceId))
        .containsExactly("2026-12-01", "2027-01-01");
  }

  @Test
  void thePoolIsFullAgainOnTheBillingDayNotTheFirst() throws Exception {
    billingDay(w, 17);
    clock.now = Instant.parse("2026-12-17T03:00:00Z"); // 12:00 on the 17th in Seoul
    model.answer = r -> new PolishModel.Reply("제목", "본문", "공유", 0, 2000);
    polish().andExpect(status().isOk());
    assertThat(balance(w.owner).get("resetsOn").asString()).isEqualTo("2027-01-17");

    // The 1st changes nothing.
    clock.now = Instant.parse("2026-12-31T15:00:00Z");
    assertThat(balance(w.owner).get("used").asLong()).isEqualTo(10);
    polish()
        .andExpect(status().isTooManyRequests())
        .andExpect(jsonPath("$.resetsOn").value("2027-01-17"));

    // Midnight of the 17th in Seoul.
    clock.now = Instant.parse("2027-01-16T15:00:00Z");
    assertThat(balance(w.owner).get("used").asLong()).isZero();
    assertThat(balance(w.owner).get("resetsOn").asString()).isEqualTo("2027-02-17");
    polish().andExpect(status().isOk());
    assertThat(
            jdbc.queryForList(
                "SELECT month::text FROM ai_credit_months WHERE space_id = ? ORDER BY month",
                String.class,
                w.spaceId))
        .containsExactly("2026-12-17", "2027-01-17");
  }

  @Test
  void aSpaceWithoutABillingDayFillsOnTheFirst() throws Exception {
    billingDay(w, null);
    assertThat(balance(w.owner).get("resetsOn").asString()).isEqualTo("2027-01-01");
  }

  @Test
  void aNewSpaceTakesTheDayItIsCreatedInSeoul() throws Exception {
    World other = f.world();
    Integer today =
        jdbc.queryForObject(
            "SELECT extract(day FROM (now() AT TIME ZONE 'Asia/Seoul'))::int", Integer.class);
    assertThat(
            jdbc.queryForObject(
                "SELECT billing_day FROM spaces WHERE id = ?", Integer.class, other.spaceId))
        .isEqualTo(today);
  }

  @Test
  void concurrentChargesAllCount() throws Exception {
    int calls = 24;
    ExecutorService pool = Executors.newFixedThreadPool(8);
    CountDownLatch start = new CountDownLatch(1);
    List<Future<Long>> charged = new ArrayList<>();
    try {
      for (int i = 0; i < calls; i++) {
        Callable<Long> call =
            () -> {
              start.await();
              return credits.charge(
                  w.spaceId,
                  w.eventId,
                  w.owner.id(),
                  "TEST",
                  "claude-opus-5-5",
                  1500,
                  300); // 1.5 + 1.5 → 3
            };
        charged.add(pool.submit(call));
      }
      start.countDown();
      long sum = 0;
      for (Future<Long> each : charged) {
        sum += each.get();
      }
      assertThat(sum).isEqualTo(3L * calls);
    } finally {
      pool.shutdownNow();
    }
    assertThat(credits.balance(w.spaceId).used()).isEqualTo(3L * calls);
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM ai_usage WHERE space_id = ?", Integer.class, w.spaceId))
        .isEqualTo(calls);
    // Over the limit now: every call that comes at once is refused before the model.
    model.answer = r -> new PolishModel.Reply("제목", "본문", "공유", 1, 1);
    for (int i = 0; i < 3; i++) {
      polish().andExpect(status().isTooManyRequests());
    }
    assertThat(model.requests).isEmpty();
  }

  @Test
  void aSpaceMayHaveItsOwnLimitAndOtherSpacesAreNotTouched() throws Exception {
    jdbc.update(
        "INSERT INTO ai_credit_limits (space_id, monthly_credits) VALUES (?, 500)", w.spaceId);
    model.answer = r -> new PolishModel.Reply("제목", "본문", "공유", 0, 20000); // 100
    polish().andExpect(status().isOk());
    assertThat(balance(w.owner).get("limit").asLong()).isEqualTo(500);
    assertThat(balance(w.owner).get("remaining").asLong()).isEqualTo(400);

    World other = f.world();
    var otherBalance = f.read(other.path("/ai-credits"), other.owner.session());
    assertThat(otherBalance.get("limit").asLong()).isEqualTo(10);
    assertThat(otherBalance.get("used").asLong()).isZero();
  }

  @Test
  void operatorsOfTheEventReadItOthersDoNot() throws Exception {
    assertThat(balance(w.operator("STAFF")).get("limit").asLong()).isEqualTo(10);
    World other = f.world();
    f.mvc
        .perform(get(w.path("/ai-credits")).cookie(other.owner.session()))
        .andExpect(status().isNotFound());
    f.mvc.perform(get(w.path("/ai-credits"))).andExpect(status().isUnauthorized());
  }

  /** DEC-164: the OWNER sees everyone's calls with names, anyone else their own. */
  @Test
  void theOwnerSeesEveryCallOthersTheirOwn() throws Exception {
    Operator manager = w.operator("MANAGER");
    Operator staff = w.operator("STAFF");
    // From before V93: nobody recorded who.
    credits.recordFree(w.spaceId, w.eventId, null, "TASK_SUGGEST", "claude-opus-5-5", 10, 10);
    model.answer = r -> new PolishModel.Reply("제목", "본문", "공유", 2000, 0);
    polish().andExpect(status().isOk());
    f.mvc
        .perform(
            write(post(w.path("/notice-polish")), manager.session()).content("{\"body\":\"본문\"}"))
        .andExpect(status().isOk());

    var all = usage(w.owner, "?spaceId=" + w.spaceId);
    assertThat(all.get("items").size()).isEqualTo(3);
    var newest = all.get("items").get(0);
    assertThat(newest.get("feature").asString()).isEqualTo("NOTICE_POLISH");
    assertThat(newest.get("credits").asLong()).isEqualTo(2);
    assertThat(newest.get("userName").asString()).isEqualTo("MANAGER 운영자");
    assertThat(newest.get("eventName").asString())
        .isEqualTo(
            jdbc.queryForObject("SELECT name FROM events WHERE id = ?", String.class, w.eventId));
    assertThat(all.get("items").get(2).get("userName").isNull()).isTrue();
    assertThat(all.get("items").get(2).get("credits").asLong()).isZero();
    assertThat(all.get("balance").get("used").asLong()).isEqualTo(4);

    var mine = usage(manager, "?spaceId=" + w.spaceId);
    assertThat(mine.get("items").size()).isEqualTo(1);
    assertThat(mine.get("items").get(0).get("userName").isNull()).isTrue();
    assertThat(usage(staff, "?spaceId=" + w.spaceId).get("items").size()).isZero();

    // Without a space (an outside collaborator): one's own, and no balance.
    var alone = usage(manager, "");
    assertThat(alone.get("items").size()).isEqualTo(1);
    assertThat(alone.get("balance").isNull()).isTrue();

    // Out of the space and the event: the call stays, the event's name does not.
    jdbc.update("DELETE FROM event_users WHERE user_id = ?", manager.id());
    jdbc.update("UPDATE members SET status = 'LEFT' WHERE user_id = ?", manager.id());
    assertThat(usage(manager, "").get("items").get(0).get("eventName").isNull()).isTrue();
  }

  @Test
  void usageIsPagedAndClosedToOtherSpaces() throws Exception {
    for (int i = 1; i <= 3; i++) {
      credits.charge(w.spaceId, w.eventId, w.owner.id(), "TEST", "claude-opus-5-5", 1000L * i, 0);
    }
    String space = "?spaceId=" + w.spaceId;
    var first = usage(w.owner, space + "&limit=2");
    assertThat(first.get("items").size()).isEqualTo(2);
    assertThat(first.get("items").get(0).get("credits").asLong()).isEqualTo(3);
    var second = usage(w.owner, space + "&limit=2&before=" + first.get("nextBefore").asLong());
    assertThat(second.get("items").size()).isEqualTo(1);
    assertThat(second.get("items").get(0).get("credits").asLong()).isEqualTo(1);
    assertThat(second.get("nextBefore").isNull()).isTrue();

    World other = f.world();
    f.mvc
        .perform(get("/api/v1/operator/ai-usage" + space).cookie(other.owner.session()))
        .andExpect(status().isNotFound());
    f.mvc
        .perform(get("/api/v1/operator/ai-usage?limit=51").cookie(w.owner.session()))
        .andExpect(status().isBadRequest());
    f.mvc.perform(get("/api/v1/operator/ai-usage")).andExpect(status().isUnauthorized());
  }

  private tools.jackson.databind.JsonNode usage(Operator by, String query) throws Exception {
    return f.read("/api/v1/operator/ai-usage" + query, by.session());
  }

  private tools.jackson.databind.JsonNode balance(Operator by) throws Exception {
    return f.read(w.path("/ai-credits"), by.session());
  }
}
