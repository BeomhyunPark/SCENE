package app.scene.event.schedule;

import static app.scene.event.schedule.ScheduleFixture.write;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.event.schedule.ScheduleFixture.World;
import app.scene.event.schedule.paste.PasteModel;
import app.scene.event.schedule.paste.ScheduleDraftModel;
import app.scene.support.PostgresTestcontainer;
import jakarta.servlet.http.Cookie;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.json.JsonMapper;

/**
 * "새로 짜기" (DEC-149) with a fake model: what goes out, each row checked and sent on its own, who may
 * ask, and that only a whole answer is charged. The period is 2027-01-22 (금) ~ 01-24 (일).
 */
@SpringBootTest(
    properties = {
      "scene.ai.anthropic-api-key=test-key-not-real",
      "scene.ai.event-daily-limit=3",
      "scene.ai.space-daily-limit=100"
    })
@Import({PostgresTestcontainer.class, ScheduleAiFakes.class})
@ExtendWith(OutputCaptureExtension.class)
class ScheduleDraftHttpIT {

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;
  @Autowired ScheduleAiFakes.FakeDraft model;

  ScheduleFixture f;
  World w;

  @BeforeEach
  void setUp() throws Exception {
    model.reset();
    f = new ScheduleFixture(context, jdbc, json);
    w = f.world();
  }

  ResultActions draft(Cookie by, Object body) throws Exception {
    return f.mvc.perform(write(post(w.path("/schedule-draft/stream")), by).content(f.json(body)));
  }

  String events(Object body) throws Exception {
    return draft(w.owner, body)
        .andExpect(status().isOk())
        .andReturn()
        .getResponse()
        .getContentAsString(StandardCharsets.UTF_8);
  }

  static PasteModel.Row row(String day, String start, String end, String title, String place) {
    return new PasteModel.Row(day, start, end, title, place, "PROGRAM");
  }

  long charged() {
    return w.count(
        "SELECT count(*) FROM ai_usage WHERE event_id = ? AND feature = 'SCHEDULE_DRAFT'");
  }

  @Test
  void draftsFromTheEventAloneWithWhatIsAlreadyThereAndSavesNothing() throws Exception {
    w.create(1, "18:00", "저녁 문의 010-1111-2222", "ALL");
    model.rows = List.of(row("1", "14:00", "15:00", "도착", ""), row("9", "09:00", "", "해산", ""));

    String events = events(Map.of());

    assertThat(events.split("event: item")).hasSize(3);
    assertThat(events)
        .contains("\"title\":\"도착\"")
        .contains("DAY_OUT_OF_PERIOD")
        .contains("event: done");
    ScheduleDraftModel.Request sent = model.requests.getFirst();
    assertThat(sent.eventName()).isEqualTo("수련회");
    assertThat(sent.days()).hasSize(3).first().isEqualTo("1일차 2027-01-22 1월 22일 (금)");
    assertThat(sent.reference()).isEmpty();
    assertThat(sent.existing()).containsExactly("1일차 18:00 저녁 문의 [연락처1]");
    assertThat(w.count("SELECT count(*) FROM schedule_items WHERE event_id = ?")).isEqualTo(1);
    assertThat(charged()).isEqualTo(1);
  }

  @Test
  void tasksAndTheLastRetrospectiveGoOutWhenThereAreAny() throws Exception {
    // DEC-163
    model.rows = List.of(row("1", "14:00", "", "도착", ""));
    events(Map.of());
    assertThat(model.requests.getLast().tasks()).isEmpty();
    assertThat(model.requests.getLast().lastRetrospective()).isEmpty();

    jdbc.update("UPDATE events SET event_type = 'RETREAT' WHERE id = ?", w.eventId);
    jdbc.update(
        "INSERT INTO tasks (id, space_id, event_id, title, status)"
            + " VALUES (?, ?, ?, '강사 섭외 010-1111-2222', 'TODO')",
        UUID.randomUUID(),
        w.spaceId,
        w.eventId);
    UUID past = UUID.randomUUID();
    jdbc.update(
        "INSERT INTO events (id, space_id, name, lifecycle_status, event_type, start_date,"
            + " end_date) VALUES (?, ?, '지난 행사', 'ENDED', 'RETREAT', DATE '2026-01-10',"
            + " DATE '2026-01-11')",
        past,
        w.spaceId);
    UUID owner =
        jdbc.queryForObject(
            "SELECT user_id FROM members WHERE space_id = ? AND role = 'OWNER'",
            UUID.class,
            w.spaceId);
    jdbc.update(
        "INSERT INTO event_retrospectives (event_id, space_id, body, version, updated_by,"
            + " updated_at) VALUES (?, ?, '쉬는 시간이 짧았다. 010-3333-4444', 1, ?, now())",
        past,
        w.spaceId,
        owner);
    events(Map.of());
    ScheduleDraftModel.Request sent = model.requests.getLast();
    assertThat(sent.tasks()).containsExactly("강사 섭외");
    assertThat(sent.lastEventName()).isEqualTo("지난 행사");
    assertThat(sent.lastRetrospective()).startsWith("쉬는 시간이 짧았다.").doesNotContain("3333");
  }

  @Test
  void anEarlierTimetableGoesOutMaskedAndNoContactComesBack(CapturedOutput output)
      throws Exception {
    model.rows = List.of(row("1", "10:00", "", "접수 [연락처1]", "본당 010-9999-8888"));

    String events = events(Map.of("text", "작년비밀표 1일차 10:00 접수 010-2222-3333"));

    assertThat(model.requests.getFirst().reference())
        .contains("작년비밀표")
        .contains("[연락처1]")
        .doesNotContain("010-2222-3333");
    assertThat(events)
        .contains("\"title\":\"접수\"")
        .contains("\"place\":\"본당\"")
        .doesNotContain("010-", "연락처");
    assertThat(output.getAll()).contains("schedule draft ok").doesNotContain("작년비밀표");
  }

  @Test
  void aFailureBeforeTheFirstRowIsAProblemAndAfterItKeepsTheRowsAndNeitherIsCharged()
      throws Exception {
    model.failure = "timeout";
    draft(w.owner, Map.of())
        .andExpect(status().isBadGateway())
        .andExpect(jsonPath("$.code").value("AI_FAILED"));

    model.rows = List.of(row("1", "14:00", "", "도착", ""));
    assertThat(events(Map.of()))
        .contains("\"title\":\"도착\"")
        .contains("event: failed")
        .contains("AI_FAILED")
        .doesNotContain("event: done");
    assertThat(charged()).isZero();
  }

  @Test
  void tappedAnswersGoOutAsLinesWithFlightsOnBothClocks() throws Exception {
    model.rows = List.of(row("1", "14:00", "", "도착", ""));
    events(
        Map.of(
            "answers",
            Map.of(
                "startTime",
                "09:30",
                "endTime",
                "15:00",
                "include",
                List.of("특강", " 문의 010-1111-2222 "),
                "pace",
                "RELAXED")));
    assertThat(model.requests.getLast().answers())
        .containsExactly(
            "1일차 모이는 시각: 09:30", "3일차 마치는 시각: 15:00", "꼭 넣을 것: 특강, 문의 [연락처1]", "하루 일정: 여유 있게");

    jdbc.update("UPDATE events SET time_zone = 'Asia/Phnom_Penh' WHERE id = ?", w.eventId);
    events(Map.of("answers", Map.of("startTime", "01:00", "endTime", "14:00")));
    assertThat(model.requests.getLast().answers())
        .containsExactly(
            "가는 비행기: 1일차에 한국에서 출발. 한국 시간 01:00, 현지 시각 전날 23:00",
            "오는 비행기: 3일차에 현지에서 출발. 현지 시각 14:00, 한국 시간 16:00");
  }

  @Test
  void staffMayNotAndBadInputNeverReachesTheModel() throws Exception {
    draft(w.operator("STAFF"), Map.of()).andExpect(status().isForbidden());
    draft(w.owner, Map.of("text", "가".repeat(6001))).andExpect(status().isBadRequest());
    draft(w.owner, Map.of("images", "x")).andExpect(status().isBadRequest());
    for (Map<String, Object> answers :
        List.<Map<String, Object>>of(
            Map.of("startTime", "25:00"),
            Map.of("pace", "FAST"),
            Map.of("include", List.of("가".repeat(31))))) {
      draft(w.owner, Map.of("answers", answers)).andExpect(status().isBadRequest());
    }
    w.lifecycle("ENDED");
    draft(w.owner, Map.of()).andExpect(status().isConflict());
    w.lifecycle("ACTIVE");
    jdbc.update("UPDATE events SET start_date = NULL, end_date = NULL WHERE id = ?", w.eventId);
    draft(w.owner, Map.of())
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.reason").value("EVENT_PERIOD_REQUIRED"));
    assertThat(model.requests).isEmpty();
  }
}
