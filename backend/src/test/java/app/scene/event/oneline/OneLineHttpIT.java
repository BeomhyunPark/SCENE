package app.scene.event.oneline;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.common.web.RequestIdFilter;
import app.scene.event.oneline.OneLineModel.Ask;
import app.scene.event.oneline.OneLineModel.Reply;
import app.scene.event.oneline.OneLineModel.Request;
import app.scene.event.oneline.OneLineModel.Ride;
import app.scene.event.oneline.OneLineModel.Someone;
import app.scene.support.MovableClock;
import app.scene.support.PostgresTestcontainer;
import jakarta.servlet.http.Cookie;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.UUID;
import java.util.function.Function;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers;
import org.springframework.session.web.http.SessionRepositoryFilter;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

/**
 * 참가자 빠른 수정 (DEC-179) with a key set and a fake model: what goes out, what the server works out
 * around it, the questions it asks instead of guessing, saving all or nothing, and putting it back.
 * No test reaches the API.
 */
@SpringBootTest(properties = "scene.ai.anthropic-api-key=test-key-not-real")
@Import({PostgresTestcontainer.class, MovableClock.Config.class, OneLineHttpIT.Fake.class})
@ExtendWith(OutputCaptureExtension.class)
class OneLineHttpIT {

  private static final String CSRF = "csrf-token";

  /** Friday to Sunday: dinner and worship, three meals and worship, breakfast. */
  private static final String SETUP =
      "{\"gender\":true,\"middleGroup\":false,\"cell\":false,"
          + "\"attendance\":{\"partial\":true,\"worshipOnly\":false,\"mode\":\"%s\"},"
          + "\"schedule\":[{\"breakfast\":false,\"lunch\":false,\"dinner\":true,\"worship\":true},"
          + "{\"breakfast\":true,\"lunch\":true,\"dinner\":true,\"worship\":true},"
          + "{\"breakfast\":true,\"lunch\":false,\"dinner\":false,\"worship\":false}],"
          + "\"transport\":{\"groupBus\":true,\"worshipShuttle\":false,\"car\":true,"
          + "\"publicTransit\":true,\"support\":false,\"partialByTime\":true}}";

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;
  @Autowired MovableClock clock;
  @Autowired FakeModel model;

  MockMvc mvc;

  @BeforeEach
  void setUp() {
    model.reset();
    clock.travelTo(Instant.parse("2027-01-22T07:20:00Z"));
    mvc =
        MockMvcBuilders.webAppContextSetup(context)
            .addFilters(
                context.getBean(RequestIdFilter.class),
                context.getBean(SessionRepositoryFilter.class))
            .apply(SecurityMockMvcConfigurers.springSecurity())
            .build();
  }

  @AfterEach
  void realClock() {
    clock.reset();
  }

  @Test
  void aLateArrivalShowsWhatFollowsSavesTogetherAndGoesBack(CapturedOutput output)
      throws Exception {
    World w = world("RANGE");
    UUID sky = w.add("김하늘", "88", "opt_female", "opt_group");
    UUID bus = w.ride("1호차", "OUTBOUND", 12, 1, "08:00");
    UUID busBack = w.ride("1호차", "RETURN", 12, 3, "14:00");
    UUID room = w.room("은혜관 203호", 4, null);
    w.board(sky, "OUTBOUND", bus);
    w.board(sky, "RETURN", busBack);
    w.sleep(sky, room);
    model.answer = r -> reply(from("[사람1]", "d2_dinner"));

    JsonNode preview = w.preview("하늘이 내일 저녁에 온대 010-1234-5678");

    // What went out: the token, the masked phone, the day by day slots. No name, ride or room.
    Request sent = model.requests.getFirst();
    assertThat(sent.line()).isEqualTo("[사람1]이 내일 저녁에 온대 [연락처1]");
    assertThat(sent.now()).isEqualTo("2027년 1월 22일 (금) 16:20");
    assertThat(sent.people()).containsExactly(new Someone("[사람1]", "d1_dinner", "d3_breakfast"));
    assertThat(sent.days()).hasSize(3);
    assertThat(sent.days().get(1).slots().get(2).label()).isEqualTo("저녁 (18:00)");
    assertThat(sent.toString()).doesNotContain("하늘", "1호차", "은혜관", "1234");

    assertThat(preview.get("question").isNull()).isTrue();
    assertThat(preview.get("message").isNull()).isTrue();
    JsonNode person = preview.get("people").get(0);
    assertThat(person.get("name").asString()).isEqualTo("김하늘");
    assertThat(person.get("cohort").asString()).isEqualTo("88");
    assertThat(rows(person))
        .containsExactly(
            "참석: 전체 참석 → 23일(토) 저녁부터", "갈 때 차량: 1호차 → 미배정", "올 때 차량: 1호차 그대로", "방: 은혜관 203호 그대로");
    assertThat(w.attendance(sky)).isEqualTo("opt_full");

    JsonNode applied = w.apply(changes(person));

    assertThat(w.attendance(sky)).isEqualTo("opt_partial");
    assertThat(w.answer(sky, "ARRIVAL_SLOT")).isEqualTo("opt_d2_dinner");
    assertThat(w.answer(sky, "DEPARTURE_SLOT")).isEqualTo("opt_d3_breakfast");
    // The form offers the bus only from the first slot on, so that answer goes with the edit.
    assertThat(w.answer(sky, "TRANSPORT_IN")).isNull();
    assertThat(w.rideOf(sky, "OUTBOUND")).isNull();
    assertThat(w.rideOf(sky, "RETURN")).isEqualTo(busBack);
    assertThat(w.roomOf(sky)).isEqualTo(room);
    // The room was on the screen next to the new attendance: nothing left to look at again.
    assertThat(w.review(sky).isNull()).isTrue();
    assertThat(applied.get("ridesUnpublished").asBoolean()).isFalse();
    assertThat(applied.get("roomsUnpublished").asBoolean()).isFalse();

    w.apply((ArrayNode) applied.get("undo"));

    assertThat(w.attendance(sky)).isEqualTo("opt_full");
    assertThat(w.answer(sky, "ARRIVAL_SLOT")).isNull();
    assertThat(w.answer(sky, "TRANSPORT_IN")).isEqualTo("opt_group");
    assertThat(w.rideOf(sky, "OUTBOUND")).isEqualTo(bus);
    assertThat(w.review(sky).isNull()).isTrue();
    assertThat(model.requests).hasSize(1);
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM ai_usage WHERE event_id = ? AND feature = 'ONE_LINE'",
                Integer.class,
                w.eventId))
        .isEqualTo(1);
    assertThat(output.getAll()).contains("one line ok").doesNotContain("하늘이 내일");
  }

  @Test
  void asksWhoAndWhichSlotInsteadOfGuessing() throws Exception {
    World w = world("RANGE");
    w.add("김하늘", "88", "opt_female", "opt_group");
    UUID other = w.add("최하늘", "91", "opt_female", "opt_group");
    model.answer = r -> reply(from("[사람1]", "d2"));

    JsonNode who = w.preview("하늘이 내일 온대");

    assertThat(model.requests).isEmpty();
    assertThat(who.get("question").get("text").asString()).isEqualTo("누구인가요?");
    assertThat(labels(who)).containsExactly("88 김하늘", "91 최하늘");

    JsonNode when = w.next(who, "91 최하늘");

    assertThat(model.requests).hasSize(1);
    assertThat(when.get("question").get("text").asString()).isEqualTo("최하늘 님은 언제부터 참석하나요?");
    assertThat(labels(when))
        .containsExactly("23일(토) 아침부터", "23일(토) 점심부터", "23일(토) 저녁부터", "23일(토) 집회부터");

    JsonNode done = w.next(when, "23일(토) 점심부터");

    // The answer to a question does not call the model again.
    assertThat(model.requests).hasSize(1);
    JsonNode person = done.get("people").get(0);
    assertThat(person.get("participantId").asString()).isEqualTo(other.toString());
    assertThat(rows(person)).containsExactly("참석: 전체 참석 → 23일(토) 점심부터");
  }

  @Test
  void leavingBeforeTheyComeAsksHowLongTheyStay() throws Exception {
    World w = world("RANGE");
    UUID sky = w.add("김하늘", "88", "opt_female", null);
    model.answer = r -> reply(to("[사람1]", "d1_worship"));
    w.apply(changes(w.preview("하늘이 오늘 집회까지만 있는대").get("people").get(0)));
    assertThat(w.answer(sky, "DEPARTURE_SLOT")).isEqualTo("opt_d1_worship");

    model.answer = r -> reply(from("[사람1]", "d2_worship"));
    JsonNode asked = w.preview("하늘이 내일 집회에 온대");
    assertThat(asked.get("question").get("text").asString()).isEqualTo("김하늘 님은 언제까지 참석하나요?");
    assertThat(labels(asked)).containsExactly("23일(토) 집회까지", "24일(일) 아침까지");
    assertThat(rows(w.next(asked, "24일(일) 아침까지").get("people").get(0)))
        .containsExactly("참석: 22일(금) 집회까지 → 23일(토) 집회부터");

    model.answer =
        r -> reply(new Ask("[사람1]", false, true, "", false, "", false, List.of(), "", false));
    JsonNode whole = w.preview("하늘이 다 온대").get("people").get(0);
    assertThat(rows(whole)).containsExactly("참석: 22일(금) 집회까지 → 전체 참석");
    w.apply(changes(whole));
    assertThat(w.attendance(sky)).isEqualTo("opt_full");
  }

  @Test
  void aFullRideIsRefusedAndTheRestStillApplies() throws Exception {
    World w = world("RANGE");
    UUID min = w.add("박민준", "90", "opt_male", "opt_group");
    UUID rider = w.add("이서연", "92", "opt_female", "opt_group");
    UUID one = w.ride("1호차", "OUTBOUND", 12, null, null);
    UUID three = w.ride("3호차", "OUTBOUND", 1, null, null);
    w.ride("13호차", "OUTBOUND", 12, null, null);
    UUID from = w.room("은혜관 203호", 4, null);
    UUID to = w.room("은혜관 205호", 4, "opt_female");
    w.board(min, "OUTBOUND", one);
    w.board(rider, "OUTBOUND", three);
    w.sleep(min, from);
    model.answer =
        r ->
            reply(
                new Ask(
                    "[사람1]",
                    false,
                    false,
                    "",
                    false,
                    "",
                    false,
                    List.of(new Ride("", "3호차", false, false)),
                    "205호",
                    false));

    JsonNode person = w.preview("민준이 3호차로, 방은 205호로").get("people").get(0);

    assertThat(rows(person))
        .containsExactly("갈 때 차량: 1호차 → 3호차 (정원 1명이 다 찼어요.)", "방: 은혜관 203호 → 은혜관 205호 [여성 방이에요.]");
    w.apply(changes(person));
    assertThat(w.rideOf(min, "OUTBOUND")).isEqualTo(one);
    assertThat(w.roomOf(min)).isEqualTo(to);
  }

  @Test
  void twoPeopleCanSwapSeatsAndAnUnknownRideIsAsked() throws Exception {
    World w = world("RANGE");
    UUID min = w.add("박민준", "90", "opt_male", "opt_group");
    UUID seo = w.add("이서연", "92", "opt_female", "opt_group");
    UUID one = w.ride("1호차", "OUTBOUND", 1, null, null);
    UUID two = w.ride("2호차", "OUTBOUND", 1, null, null);
    w.board(min, "OUTBOUND", one);
    w.board(seo, "OUTBOUND", two);
    model.answer = r -> reply(rides("[사람1]", "2호차"), rides("[사람2]", "1호차"));

    JsonNode swap = w.preview("민준이는 2호차, 서연이는 1호차로 바꿔 줘");
    ArrayNode all = changes(swap.get("people").get(0));
    all.addAll(changes(swap.get("people").get(1)));
    w.apply(all);
    assertThat(w.rideOf(min, "OUTBOUND")).isEqualTo(two);
    assertThat(w.rideOf(seo, "OUTBOUND")).isEqualTo(one);

    model.answer = r -> reply(rides("[사람1]", "승합차"));
    JsonNode asked = w.preview("민준이 승합차로");
    assertThat(asked.get("question").get("text").asString()).isEqualTo("박민준 님이 탈 차를 골라 주세요.");
    assertThat(labels(asked)).containsExactly("1호차", "2호차");
  }

  @Test
  void ownCarTakesThemOutOfBothWaysAndBack() throws Exception {
    World w = world("RANGE");
    UUID sky = w.add("김하늘", "88", "opt_female", "opt_group");
    UUID there = w.ride("1호차", "OUTBOUND", 12, null, null);
    UUID back = w.ride("2호차", "RETURN", 12, null, null);
    w.board(sky, "OUTBOUND", there);
    w.board(sky, "RETURN", back);
    model.answer =
        r ->
            reply(
                new Ask(
                    "[사람1]",
                    false,
                    false,
                    "",
                    false,
                    "",
                    false,
                    List.of(new Ride("", "", true, false)),
                    "",
                    false));

    JsonNode person = w.preview("하늘이 자차로 온대").get("people").get(0);
    assertThat(rows(person)).containsExactly("차량: 갈 때 1호차, 올 때 2호차 → 자차");
    JsonNode applied = w.apply(changes(person));

    assertThat(w.answer(sky, "TRANSPORT_IN")).isEqualTo("opt_car");
    assertThat(w.rideOf(sky, "OUTBOUND")).isNull();
    assertThat(w.rideOf(sky, "RETURN")).isNull();
    w.apply((ArrayNode) applied.get("undo"));
    assertThat(w.answer(sky, "TRANSPORT_IN")).isEqualTo("opt_group");
    assertThat(w.rideOf(sky, "OUTBOUND")).isEqualTo(there);
    assertThat(w.rideOf(sky, "RETURN")).isEqualTo(back);
  }

  @Test
  void notComingIsOfferedAsAWithdrawAndSavesNothingItself() throws Exception {
    World w = world("RANGE");
    UUID sky = w.add("김하늘", "88", "opt_female", "opt_group");
    w.board(sky, "OUTBOUND", w.ride("1호차", "OUTBOUND", 12, null, null));
    w.sleep(sky, w.room("은혜관 203호", 4, null));
    model.answer =
        r -> reply(new Ask("[사람1]", true, false, "", false, "", false, List.of(), "", false));

    JsonNode person = w.preview("하늘이 못 온대").get("people").get(0);

    assertThat(person.get("withdraw").asBoolean()).isTrue();
    assertThat(person.get("applicationId").asString()).isEqualTo(w.application(sky).toString());
    assertThat(person.get("note").asString()).isEqualTo("1호차, 은혜관 203호에서도 빠져요.");
    assertThat(rows(person)).containsExactly("신청: 전체 참석 → 취소");
    assertThat(changes(person)).isEmpty();
  }

  @Test
  void aStaleRowSavesNothingAtAll() throws Exception {
    World w = world("RANGE");
    UUID sky = w.add("김하늘", "88", "opt_female", "opt_group");
    UUID one = w.ride("1호차", "OUTBOUND", 12, 1, "08:00");
    UUID two = w.ride("2호차", "OUTBOUND", 12, 1, "08:00");
    w.board(sky, "OUTBOUND", one);
    model.answer = r -> reply(from("[사람1]", "d2_dinner"));
    ArrayNode changes = changes(w.preview("하늘이 내일 저녁에 온대").get("people").get(0));
    w.move(sky, "OUTBOUND", one, two);

    w.send("/one-line/apply", json.createObjectNode().set("changes", changes))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("CONCURRENT_MODIFICATION"));

    assertThat(w.attendance(sky)).isEqualTo("opt_full");
    assertThat(w.rideOf(sky, "OUTBOUND")).isEqualTo(two);
  }

  @Test
  void aDayByDayFormIsWrittenInDaysAndLosesTheRoom() throws Exception {
    World w = world("DAYS");
    UUID sky = w.add("김하늘", "88", "opt_female", null);
    UUID room = w.room("은혜관 203호", 4, null);
    w.sleep(sky, room);
    model.answer = r -> reply(from("[사람1]", "d2"));

    JsonNode person = w.preview("하늘이 내일부터 온대").get("people").get(0);

    assertThat(model.requests.getFirst().days().getFirst().slots()).isEmpty();
    // Someone who comes by the day sleeps no night (#1328).
    assertThat(rows(person)).containsExactly("참석: 전체 참석 → 23일(토)부터", "방: 은혜관 203호 → 미배정");
    w.apply(changes(person));
    assertThat(w.attendance(sky)).isEqualTo("opt_partial");
    assertThat(w.roomOf(sky)).isNull();
  }

  @Test
  void aFormWithoutPartialAttendanceStillFixesTheRide() throws Exception {
    World w = world("RANGE", "\"partial\":true", "\"partial\":false");
    UUID sky = w.add("김하늘", "88", "opt_female", "opt_group");
    UUID one = w.ride("1호차", "OUTBOUND", 12, 1, "08:00");
    w.board(sky, "OUTBOUND", one);
    model.answer = r -> reply(from("[사람1]", "d2"));

    JsonNode person = w.preview("하늘이 내일 온대").get("people").get(0);

    assertThat(rows(person))
        .containsExactly("참석: 전체 참석 → 23일(토)부터 (신청서에 부분 참석이 없어요.)", "갈 때 차량: 1호차 → 미배정");
    w.apply(changes(person));
    assertThat(w.rideOf(sky, "OUTBOUND")).isNull();
  }

  @Test
  void whoMayUseItAndWhatNeverReachesTheModel() throws Exception {
    World w = world("RANGE");
    assertThat(w.available(w.owner)).isFalse();
    w.add("김하늘", "88", "opt_female", null);
    assertThat(w.available(w.owner)).isTrue();

    assertThat(w.preview("철수 내일 온대").get("message").asString()).isEqualTo("명단에서 이름을 찾지 못했어요.");
    w.send("/one-line", json.createObjectNode().put("text", " "))
        .andExpect(status().isBadRequest());
    w.send("/one-line", json.createObjectNode().put("text", "가".repeat(501)))
        .andExpect(status().isBadRequest());
    w.send("/one-line/apply", json.createObjectNode()).andExpect(status().isBadRequest());

    UUID staff = user("Staff");
    member(w.spaceId, staff, "MEMBER");
    jdbc.update(
        "INSERT INTO event_users (space_id, event_id, user_id, role) VALUES (?, ?, ?, 'STAFF')",
        w.spaceId,
        w.eventId,
        staff);
    Cookie staffCookie = login(staff);
    assertThat(w.available(staffCookie)).isFalse();
    mvc.perform(write(post(w.path("/one-line")), staffCookie, "{\"text\":\"하늘이 못 온대\"}"))
        .andExpect(status().isForbidden());
    mvc.perform(
            write(post(w.path("/one-line")), login(user("Stranger")), "{\"text\":\"하늘이 못 온대\"}"))
        .andExpect(status().isNotFound());
    assertThat(model.requests).isEmpty();

    model.answer =
        r -> {
          throw new IllegalStateException("timeout");
        };
    w.send("/one-line", json.createObjectNode().put("text", "하늘이 못 온대"))
        .andExpect(status().isBadGateway())
        .andExpect(jsonPath("$.code").value("AI_FAILED"));
    model.answer = r -> new Reply(List.of(), List.of("철수"), true, 10, 10);
    assertThat(w.preview("하늘이랑 철수 회비 냈대").get("message").asString())
        .isEqualTo("‘철수’는 명단에서 찾지 못했어요. 참석, 차량, 방만 고칠 수 있어요.");

    jdbc.update("UPDATE events SET lifecycle_status = 'ENDED' WHERE id = ?", w.eventId);
    assertThat(w.available(w.owner)).isFalse();
    w.send("/one-line", json.createObjectNode().put("text", "하늘이 못 온대"))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("EVENT_ENDED"));
  }

  // ---- reading the preview ----

  /** {@code 참석: 전체 참석 → 23일(토)부터}, {@code (blocked)}, {@code [warning]}, {@code … 그대로}. */
  private static List<String> rows(JsonNode person) {
    List<String> out = new ArrayList<>();
    for (JsonNode row : person.get("rows")) {
      out.add(
          row.get("label").asString()
              + ": "
              + row.get("before").asString()
              + (row.get("after").isNull() ? " 그대로" : " → " + row.get("after").asString())
              + (row.get("blocked").isNull() ? "" : " (" + row.get("blocked").asString() + ")")
              + (row.get("warning").isNull() ? "" : " [" + row.get("warning").asString() + "]"));
    }
    return out;
  }

  private static List<String> labels(JsonNode preview) {
    List<String> out = new ArrayList<>();
    preview.get("question").get("choices").forEach(c -> out.add(c.get("label").asString()));
    return out;
  }

  private ArrayNode changes(JsonNode person) {
    ArrayNode out = json.createArrayNode();
    person.get("rows").forEach(row -> row.get("changes").forEach(out::add));
    return out;
  }

  // ---- what the fake model says ----

  private static Reply reply(Ask... asks) {
    return new Reply(List.of(asks), List.of(), false, 900, 60);
  }

  private static Ask from(String who, String from) {
    return new Ask(who, false, false, from, false, "", false, List.of(), "", false);
  }

  private static Ask to(String who, String to) {
    return new Ask(who, false, false, "", false, to, false, List.of(), "", false);
  }

  private static Ask rides(String who, String ride) {
    return new Ask(
        who,
        false,
        false,
        "",
        false,
        "",
        false,
        List.of(new Ride("", ride, false, false)),
        "",
        false);
  }

  // ---- fixtures ----

  private final class World {
    final UUID spaceId;
    final UUID eventId;
    final Cookie owner;
    String formId;
    JsonNode form;
    int people;

    World(UUID spaceId, UUID eventId, Cookie owner) {
      this.spaceId = spaceId;
      this.eventId = eventId;
      this.owner = owner;
    }

    String path(String rest) {
      return "/api/v1/operator/events/" + eventId + rest;
    }

    ResultActions send(String rest, JsonNode body) throws Exception {
      return mvc.perform(write(post(path(rest)), owner, json.writeValueAsString(body)));
    }

    JsonNode preview(String text) throws Exception {
      return read(send("/one-line", json.createObjectNode().put("text", text)));
    }

    /** Taps the choice: its {@code next} is the next body. */
    JsonNode next(JsonNode preview, String label) throws Exception {
      for (JsonNode choice : preview.get("question").get("choices")) {
        if (label.equals(choice.get("label").asString())) {
          return read(send("/one-line", choice.get("next")));
        }
      }
      throw new AssertionError("no choice " + label);
    }

    JsonNode apply(ArrayNode changes) throws Exception {
      return read(send("/one-line/apply", json.createObjectNode().set("changes", changes)));
    }

    boolean available(Cookie by) throws Exception {
      return read(mvc.perform(get(path("/one-line")).cookie(by))).get("available").asBoolean();
    }

    UUID add(String name, String cohort, String gender, String transport) throws Exception {
      ObjectNode body = json.createObjectNode().put("formId", formId);
      ArrayNode answers = body.putArray("answers");
      answers.addObject().put("fieldId", field("NAME")).put("text", name);
      answers
          .addObject()
          .put("fieldId", field("PHONE"))
          .put("text", "010-5555-00" + (10 + people++));
      answers.addObject().put("fieldId", field("COHORT")).put("text", cohort);
      choose(answers, "GENDER", gender);
      choose(answers, "ATTENDANCE", "opt_full");
      if (transport != null) {
        choose(answers, "TRANSPORT_IN", transport);
      }
      JsonNode added = read(send("/applications", body));
      return UUID.fromString(added.get("participantId").asString());
    }

    private void choose(ArrayNode answers, String key, String option) {
      if (field(key) != null) {
        answers.addObject().put("fieldId", field(key)).putObject("value").put("optionId", option);
      }
    }

    String field(String key) {
      for (JsonNode field : form.get("fields")) {
        if (key.equals(field.get("presetKey").asString(null))
            || key.equals(field.get("systemKey").asString(null))) {
          return field.get("fieldId").asString();
        }
      }
      return null;
    }

    UUID ride(String name, String leg, int capacity, Integer day, String time) throws Exception {
      ObjectNode body = json.createObjectNode().put("name", name).put("leg", leg);
      body.put("capacity", capacity);
      if (day != null) {
        body.put("departureDay", day);
        body.put("departureTime", time);
      }
      return UUID.fromString(read(send("/rides", body)).get("ride").get("rideId").asString());
    }

    UUID room(String name, int capacity, String gender) throws Exception {
      ObjectNode body = json.createObjectNode().put("name", name).put("capacity", capacity);
      if (gender != null) {
        body.put("genderOptionId", gender);
      }
      return UUID.fromString(read(send("/rooms", body)).get("room").get("roomId").asString());
    }

    void board(UUID person, String leg, UUID ride) throws Exception {
      move(person, leg, null, ride);
    }

    void move(UUID person, String leg, UUID from, UUID to) throws Exception {
      ObjectNode body = json.createObjectNode().put("leg", leg);
      ObjectNode change = body.putArray("changes").addObject();
      change.put("participantId", person.toString());
      change.put("fromRideId", from == null ? null : from.toString());
      change.put("toRideId", to.toString());
      read(send("/ride-assignments", body));
    }

    void sleep(UUID person, UUID room) throws Exception {
      ObjectNode body = json.createObjectNode();
      ObjectNode change = body.putArray("changes").addObject();
      change.put("participantId", person.toString());
      change.putNull("fromRoomId");
      change.put("toRoomId", room.toString());
      read(send("/room-assignments", body));
    }

    UUID rideOf(UUID person, String leg) {
      return jdbc
          .queryForList(
              "SELECT ride_id FROM ride_assignments WHERE participant_id = ? AND leg = ?",
              UUID.class,
              person,
              leg)
          .stream()
          .findFirst()
          .orElse(null);
    }

    UUID roomOf(UUID person) {
      return jdbc
          .queryForList(
              "SELECT room_id FROM room_assignments WHERE participant_id = ?", UUID.class, person)
          .stream()
          .findFirst()
          .orElse(null);
    }

    UUID application(UUID person) {
      return jdbc.queryForObject(
          "SELECT id FROM applications WHERE participant_id = ? AND status = 'SUBMITTED'",
          UUID.class,
          person);
    }

    /** The chosen option of a generated question in the current revision, or null. */
    String answer(UUID person, String key) {
      return jdbc
          .queryForList(
              "SELECT value ->> 'optionId' FROM answers WHERE application_id = ? AND field_id = ?",
              String.class,
              application(person),
              UUID.fromString(field(key)))
          .stream()
          .findFirst()
          .orElse(null);
    }

    String attendance(UUID person) {
      return answer(person, "ATTENDANCE");
    }

    JsonNode review(UUID person) throws Exception {
      JsonNode board = read(mvc.perform(get(path("/room-board")).cookie(owner)));
      for (JsonNode item : board.get("participants")) {
        if (person.toString().equals(item.get("participantId").asString())) {
          return item.get("review");
        }
      }
      throw new AssertionError("not on the board");
    }
  }

  private World world(String mode, String... replace) throws Exception {
    UUID spaceId = UUID.randomUUID();
    jdbc.update("INSERT INTO spaces (id, name) VALUES (?, ?)", spaceId, "One line");
    UUID ownerId = user("Owner");
    member(spaceId, ownerId, "OWNER");
    Cookie owner = login(ownerId);
    JsonNode created =
        read(
            mvc.perform(
                write(
                    post("/api/v1/operator/spaces/" + spaceId + "/events"),
                    owner,
                    "{\"name\":\"겨울 행사\"}")));
    World w = new World(spaceId, UUID.fromString(created.get("eventId").asString()), owner);
    jdbc.update(
        "UPDATE events SET start_date = ?, end_date = ? WHERE id = ?",
        LocalDate.of(2027, 1, 22),
        LocalDate.of(2027, 1, 24),
        w.eventId);
    for (String feature : List.of("rides", "rooms", "groups")) {
      mvc.perform(write(put(w.path("/features/" + feature)), owner, "")).andExpect(status().isOk());
    }
    w.formId = read(w.send("/forms", json.createObjectNode())).get("formId").asString();
    String setup = SETUP.formatted(mode);
    for (int i = 0; i < replace.length; i += 2) {
      setup = setup.replace(replace[i], replace[i + 1]);
    }
    w.form = read(mvc.perform(write(put(w.path("/forms/" + w.formId + "/setup")), owner, setup)));
    return w;
  }

  private JsonNode read(ResultActions result) throws Exception {
    result.andExpect(status().is2xxSuccessful());
    return json.readTree(
        result.andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8));
  }

  private static MockHttpServletRequestBuilder write(
      MockHttpServletRequestBuilder request, Cookie by, String body) {
    return request
        .cookie(by, new Cookie("XSRF-TOKEN", CSRF))
        .header("X-XSRF-TOKEN", CSRF)
        .contentType(MediaType.APPLICATION_JSON)
        .content(body);
  }

  private Cookie login(UUID userId) throws Exception {
    return mvc.perform(
            post("/api/v1/operator/auth/login")
                .cookie(new Cookie("XSRF-TOKEN", CSRF))
                .header("X-XSRF-TOKEN", CSRF)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"userId\":\"" + userId + "\"}"))
        .andExpect(status().isOk())
        .andReturn()
        .getResponse()
        .getCookie("SCENE_SESSION");
  }

  private UUID user(String name) {
    UUID id = UUID.randomUUID();
    jdbc.update("INSERT INTO users (id, display_name) VALUES (?, ?)", id, name);
    return id;
  }

  private void member(UUID spaceId, UUID userId, String role) {
    jdbc.update(
        "INSERT INTO members (space_id, user_id, role) VALUES (?, ?, ?)", spaceId, userId, role);
  }

  static class FakeModel implements OneLineModel {
    final List<Request> requests = Collections.synchronizedList(new ArrayList<>());
    volatile Function<Request, Reply> answer = r -> reply();

    @Override
    public Reply read(Request request) throws Failure {
      requests.add(request);
      try {
        return answer.apply(request);
      } catch (RuntimeException e) {
        throw new Failure("fake", e);
      }
    }

    void reset() {
      requests.clear();
      answer = r -> reply();
    }
  }

  @TestConfiguration(proxyBeanMethods = false)
  static class Fake {
    @Bean
    @Primary
    FakeModel fakeOneLineModel() {
      return new FakeModel();
    }
  }
}
