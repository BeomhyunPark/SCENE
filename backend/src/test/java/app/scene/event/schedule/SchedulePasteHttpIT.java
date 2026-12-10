package app.scene.event.schedule;

import static app.scene.event.schedule.ScheduleFixture.write;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.event.schedule.ScheduleFixture.World;
import app.scene.event.schedule.paste.PasteModel;
import app.scene.event.schedule.paste.SchedulePaste;
import app.scene.support.PostgresTestcontainer;
import jakarta.servlet.http.Cookie;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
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
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * 일정표 붙여넣기 (DEC-104) with a key set and a fake model: what goes out, the code's check of what comes
 * back, who may ask, the daily limit, failures, the text staying out of the logs, and "작업본에 추가"
 * (batch). No test reaches the API. The fixture's period is 2027-01-22 (금) ~ 01-24 (일).
 */
@SpringBootTest(
    properties = {
      "scene.ai.anthropic-api-key=test-key-not-real",
      "scene.ai.event-daily-limit=3",
      "scene.ai.space-daily-limit=100"
    })
@Import({PostgresTestcontainer.class, SchedulePasteHttpIT.Fake.class})
@ExtendWith(OutputCaptureExtension.class)
class SchedulePasteHttpIT {

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;
  @Autowired FakeModel model;

  ScheduleFixture f;
  World w;

  @BeforeEach
  void setUp() throws Exception {
    model.reset();
    f = new ScheduleFixture(context, jdbc, json);
    w = f.world();
  }

  ResultActions paste(Cookie by, String text) throws Exception {
    return f.mvc.perform(
        write(post(w.path("/schedule-paste")), by).content(f.json(Map.of("text", text))));
  }

  ResultActions batch(Cookie by, List<Map<String, Object>> items) throws Exception {
    return f.mvc.perform(
        write(post(w.path("/schedule/items/batch")), by).content(f.json(Map.of("items", items))));
  }

  ResultActions photos(Cookie by, Object body) throws Exception {
    return f.mvc.perform(write(post(w.path("/schedule-paste")), by).content(f.json(body)));
  }

  /** A tiny valid-looking photo of each type (the first bytes are what the server checks). */
  static final String JPEG =
      Base64.getEncoder()
          .encodeToString(new byte[] {(byte) 0xff, (byte) 0xd8, (byte) 0xff, 0x1, 0x2});

  static final String PNG =
      Base64.getEncoder()
          .encodeToString(new byte[] {(byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n', 0, 0});

  static Map<String, String> image(String mediaType, String data) {
    return Map.of("mediaType", mediaType, "data", data);
  }

  static PasteModel.Row row(String day, String start, String end, String title, String place) {
    return new PasteModel.Row(day, start, end, title, place, "PROGRAM");
  }

  @Test
  void rowsComeBackCheckedByCodeAndContactsStayOnTheServer(CapturedOutput output) throws Exception {
    assertThat(f.read("/api/v1/operator/schedule-paste", w.owner).get("available").asBoolean())
        .isTrue();
    model.answer =
        r ->
            new PasteModel.Reply(
                List.of(
                    row("1일차", "오후 2시", "15:00", "개회예배", "본당"),
                    row("토", "9:30", "", "오전 강의", ""),
                    row("4일차", "09:00", "", "해산", ""),
                    row("2", "22:00", "00:30", "찬양의 밤", ""),
                    row("3", "25:00", "", "문의 " + r.text().substring(r.text().indexOf('[')), "")),
                1500,
                900);

    paste(w.owner, "1일차 오후 2시 개회예배 (본당) 비밀문구\n문의 010-2222-3333")
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items.length()").value(5))
        .andExpect(jsonPath("$.items[0].day").value(1))
        .andExpect(jsonPath("$.items[0].startTime").value("14:00"))
        .andExpect(jsonPath("$.items[0].place").value("본당"))
        .andExpect(jsonPath("$.items[0].problems.length()").value(0))
        .andExpect(jsonPath("$.items[1].day").value(2))
        .andExpect(jsonPath("$.items[1].startTime").value("09:30"))
        .andExpect(jsonPath("$.items[2].day").doesNotExist())
        .andExpect(jsonPath("$.items[2].problems[0]").value("DAY_OUT_OF_PERIOD"))
        .andExpect(jsonPath("$.items[2].original.day").value("4일차"))
        .andExpect(jsonPath("$.items[3].problems[0]").value("END_NOT_AFTER_START"))
        .andExpect(jsonPath("$.items[4].problems[0]").value("START_UNKNOWN"))
        .andExpect(jsonPath("$.items[4].title").value("문의 010-2222-3333"));

    PasteModel.Request sent = model.requests.getFirst();
    assertThat(sent.eventName()).isEqualTo("수련회");
    assertThat(sent.days())
        .containsExactly(
            "1일차 2027-01-22 1월 22일 (금)", "2일차 2027-01-23 1월 23일 (토)", "3일차 2027-01-24 1월 24일 (일)");
    assertThat(sent.text()).contains("[연락처1]").doesNotContain("010-2222-3333");
    // Nothing is saved, and the text is not logged.
    assertThat(w.count("SELECT count(*) FROM schedule_items WHERE event_id = ?")).isZero();
    assertThat(output.getAll())
        .contains("schedule paste ok")
        .contains("rows=5")
        .doesNotContain("비밀문구");
  }

  @Test
  void managerMayStaffMayNotAndBadInputNeverReachesTheModel() throws Exception {
    model.answer = r -> new PasteModel.Reply(List.of(row("1", "10:00", "", "x", "")), 1, 1);
    paste(w.operator("MANAGER"), "10시 x").andExpect(status().isOk());
    paste(w.operator("STAFF"), "10시 x")
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    paste(w.owner, "   ")
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors[0].field").value("text"));
    paste(w.owner, "가".repeat(6001)).andExpect(status().isBadRequest());
    w.lifecycle("ENDED");
    paste(w.owner, "10시 x")
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("EVENT_ENDED"));
    w.lifecycle("ACTIVE");
    jdbc.update("UPDATE events SET start_date = NULL, end_date = NULL WHERE id = ?", w.eventId);
    paste(w.owner, "10시 x")
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.reason").value("EVENT_PERIOD_REQUIRED"));
    assertThat(model.requests).hasSize(1);
  }

  @Test
  void failuresAre502AndCountTowardTheDailyLimit(CapturedOutput output) throws Exception {
    model.answer =
        r -> {
          throw new IllegalStateException();
        };
    paste(w.owner, "비밀일정 하나")
        .andExpect(status().isBadGateway())
        .andExpect(jsonPath("$.code").value("AI_FAILED"));
    model.answer = r -> new PasteModel.Reply(List.of(), 1, 1);
    paste(w.owner, "일정 없음")
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items.length()").value(0));
    paste(w.owner, "일정 없음").andExpect(status().isOk());
    // Limit 3 for the event: the fourth call of the day never goes out.
    paste(w.owner, "일정 없음")
        .andExpect(status().isTooManyRequests())
        .andExpect(jsonPath("$.code").value("AI_DAILY_LIMIT"));
    assertThat(model.requests).hasSize(3);
    assertThat(output.getAll()).contains("schedule paste failed").doesNotContain("비밀일정");
  }

  @Test
  void photosGoOutAsTheyCameAndReturnTheSameCheckedRows(CapturedOutput output) throws Exception {
    model.answer =
        r -> new PasteModel.Reply(List.of(row("2일차", "오후 7시", "", "저녁 집회", "본당")), 3000, 400);

    photos(w.owner, Map.of("images", List.of(image("image/jpeg", JPEG), image("image/png", PNG))))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items[0].day").value(2))
        .andExpect(jsonPath("$.items[0].startTime").value("19:00"))
        .andExpect(jsonPath("$.items[0].problems.length()").value(0));
    PasteModel.Request sent = model.requests.getFirst();
    assertThat(sent.text()).isEmpty();
    assertThat(sent.images())
        .extracting(PasteModel.Image::mediaType)
        .containsExactly("image/jpeg", "image/png");
    assertThat(sent.images().getFirst().base64()).isEqualTo(JPEG);

    // Text and photos together: the text is still masked. A number the model read off a photo (the
    // screen missed it) is taken out of the title and place; the text's own number comes back.
    model.answer =
        r ->
            new PasteModel.Reply(
                List.of(
                    row("1", "10:00", "", "문의 010-9999-8888 총무", "본당 staff@church.org"),
                    row("1", "11:00", "", "연락 " + r.text().substring(r.text().indexOf('[')), "")),
                1,
                1);
    photos(
            w.owner,
            Map.of("text", "문의 010-2222-3333", "images", List.of(image("image/jpeg", JPEG))))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items[0].title").value("문의 총무"))
        .andExpect(jsonPath("$.items[0].place").value("본당"))
        .andExpect(jsonPath("$.items[1].title").value("연락 010-2222-3333"));
    assertThat(model.requests.get(1).text()).contains("[연락처1]").doesNotContain("010-2222-3333");
    assertThat(model.requests.get(1).images()).hasSize(1);

    // Nothing kept: no row, and the log has the count and size but never the data.
    assertThat(w.count("SELECT count(*) FROM schedule_items WHERE event_id = ?")).isZero();
    assertThat(output.getAll())
        .contains("images=2 imageBytes=15")
        .doesNotContain(JPEG)
        .doesNotContain(PNG);
  }

  @Test
  void badPhotosAre400AndNeverReachTheModelOrTheDailyLimit() throws Exception {
    List<Object> bad =
        List.of(
            Map.of("images", List.of(image("image/heic", JPEG))),
            Map.of("images", List.of(image("image/png", JPEG))), // says PNG, is JPEG
            Map.of("images", List.of(image("image/jpeg", "not base64!"))),
            Map.of("images", List.of(image("image/jpeg", ""))),
            Map.of("images", List.of(Map.of("mediaType", "image/jpeg"))),
            Map.of("images", "x"),
            Map.of("images", Collections.nCopies(6, image("image/jpeg", JPEG))),
            Map.of(
                "images",
                List.of(
                    image(
                        "image/jpeg",
                        Base64.getEncoder()
                            .encodeToString(bigJpeg(SchedulePaste.IMAGE_BYTES_MAX + 1))))));
    for (Object body : bad) {
      photos(w.owner, body)
          .andExpect(status().isBadRequest())
          .andExpect(jsonPath("$.errors[0].field").value("images"));
    }
    photos(w.owner, Map.of("images", List.of()))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors[0].field").value("text"));
    assertThat(model.requests).isEmpty();
    // Five is fine, and those failures did not use up the daily limit (3).
    model.answer = r -> new PasteModel.Reply(List.of(), 1, 1);
    for (int i = 0; i < 3; i++) {
      photos(w.owner, Map.of("images", Collections.nCopies(5, image("image/jpeg", JPEG))))
          .andExpect(status().isOk());
    }
  }

  static byte[] bigJpeg(int size) {
    byte[] bytes = new byte[size];
    bytes[0] = (byte) 0xff;
    bytes[1] = (byte) 0xd8;
    bytes[2] = (byte) 0xff;
    return bytes;
  }

  static Map<String, Object> item(int day, String start, String end, String title) {
    Map<String, Object> m = new LinkedHashMap<>(ScheduleFixture.item(day, start, title, "ALL"));
    m.put("endTime", end);
    m.put("place", "본당");
    return m;
  }

  @Test
  void batchAddsToTheWorkingCopyWithoutTouchingExistingItemsOrPublishing() throws Exception {
    JsonNode existing = w.create(1, "18:00", "저녁", "ALL");
    long before = w.boardVersion();

    JsonNode added =
        f.body(
            batch(
                    w.owner,
                    List.of(item(1, "14:00", "15:00", "개회예배"), item(2, "09:30", null, "오전 강의")))
                .andExpect(status().isCreated()));
    assertThat(added.get("added").asInt()).isEqualTo(2);
    assertThat(added.get("boardVersion").asLong()).isEqualTo(before + 1);

    JsonNode board = w.board();
    List<String> titles = new ArrayList<>();
    board.get("items").forEach(i -> titles.add(i.get("title").asString()));
    assertThat(titles).containsExactly("개회예배", "저녁", "오전 강의");
    JsonNode kept = board.get("items").get(1);
    assertThat(kept.get("itemId").asString()).isEqualTo(existing.get("itemId").asString());
    assertThat(kept.get("version").asInt()).isEqualTo(1);
    assertThat(board.get("publication").get("lastPublishedAt").isNull()).isTrue();
    assertThat(w.count("SELECT count(*) FROM schedule_publications WHERE event_id = ?")).isZero();
  }

  @Test
  void batchRefusesTheWholeListWhenOneRowIsWrong() throws Exception {
    batch(w.owner, List.of(item(1, "14:00", "15:00", "a"), item(4, "09:00", null, "b")))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors[0].field").value("day"))
        .andExpect(jsonPath("$.index").value(1));
    batch(w.owner, List.of(item(1, "22:00", "00:30", "밤")))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors[0].field").value("endTime"));
    Map<String, Object> linked = item(1, "12:00", null, "점심");
    linked.put("category", "MEAL");
    linked.put("slotId", "opt_d1_lunch");
    batch(w.owner, List.of(linked))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors[0].field").value("slotId"));
    batch(w.owner, List.of()).andExpect(status().isBadRequest());
    batch(w.operator("STAFF"), List.of(item(1, "14:00", null, "a")))
        .andExpect(status().isForbidden());
    assertThat(w.count("SELECT count(*) FROM schedule_items WHERE event_id = ?")).isZero();
  }

  /** Answers with {@link #answer}; records what it was asked. */
  static class FakeModel implements PasteModel {
    final List<Request> requests = Collections.synchronizedList(new ArrayList<>());
    volatile Function<Request, Reply> answer = r -> new Reply(List.of(), 0, 0);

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
      answer = r -> new Reply(List.of(), 0, 0);
    }
  }

  @TestConfiguration(proxyBeanMethods = false)
  static class Fake {
    @Bean
    @Primary
    FakeModel fakePasteModel() {
      return new FakeModel();
    }
  }
}
