package app.scene.event.schedule;

import static app.scene.event.schedule.ScheduleFixture.write;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.event.form.importer.FormImportModel;
import app.scene.event.schedule.ScheduleFixture.World;
import app.scene.support.PostgresTestcontainer;
import jakarta.servlet.http.Cookie;
import java.util.List;
import java.util.Map;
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
 * 쓰던 구글 폼 옮기기 (DEC-175) with a key set and a fake model: what goes out, what comes back, who may
 * ask, the daily limit, failures, and that nothing is saved or logged. It sits here to share the
 * context of {@link ScheduleAiFakes}; the check of each question is {@code ImportedFormTest}.
 */
@SpringBootTest(
    properties = {
      "scene.ai.anthropic-api-key=test-key-not-real",
      "scene.ai.event-daily-limit=3",
      "scene.ai.space-daily-limit=100"
    })
@Import({PostgresTestcontainer.class, ScheduleAiFakes.class})
@ExtendWith(OutputCaptureExtension.class)
class FormImportHttpIT {

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;
  @Autowired ScheduleAiFakes.FakeImport model;

  ScheduleFixture f;
  World w;

  @BeforeEach
  void setUp() throws Exception {
    model.reset();
    f = new ScheduleFixture(context, jdbc, json);
    w = f.world();
  }

  ResultActions read(Cookie by, Object body) throws Exception {
    return f.mvc.perform(write(post(w.path("/form-import")), by).content(f.json(body)));
  }

  static FormImportModel.Reply reply(String notice, FormImportModel.Question... questions) {
    return new FormImportModel.Reply(notice, List.of(questions), 3000, 1200);
  }

  static FormImportModel.Question question(int number, String label, String type, String use) {
    return new FormImportModel.Question(
        number, label, "", type, true, List.of(), false, use, List.of(), 0, List.of());
  }

  static final Map<String, String> PHOTO =
      Map.of("mediaType", "image/jpeg", "data", SchedulePasteHttpIT.JPEG);

  @Test
  void questionsComeBackAndTheFormStaysAsItIs(CapturedOutput output) throws Exception {
    assertThat(f.read("/api/v1/operator/form-import", w.owner).get("available").asBoolean())
        .isTrue();
    int fields = w.count("SELECT count(*) FROM fields WHERE event_id = ?");
    model.answer =
        r ->
            reply(
                "문의 " + r.text().substring(r.text().indexOf('['), r.text().indexOf(']') + 1),
                question(1, "이름", "SHORT_TEXT", "NAME"),
                new FormImportModel.Question(
                    2,
                    "처음 오셨나요?",
                    "",
                    "SINGLE_CHOICE",
                    true,
                    List.of("네", "아니오"),
                    false,
                    "",
                    List.of(),
                    0,
                    List.of()),
                new FormImportModel.Question(
                    3,
                    "누구 소개로 오셨나요?",
                    "",
                    "SHORT_TEXT",
                    false,
                    List.of(),
                    false,
                    "",
                    List.of(),
                    2,
                    List.of("네")));

    read(w.owner, Map.of("text", "비밀문구 신청서\n문의 010-2222-3333\n이름"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.notice").value("문의 010-2222-3333"))
        .andExpect(jsonPath("$.questions.length()").value(3))
        .andExpect(jsonPath("$.questions[0].use").value("NAME"))
        .andExpect(jsonPath("$.questions[1].type").value("YES_NO"))
        .andExpect(jsonPath("$.questions[2].when.question").value(2))
        .andExpect(jsonPath("$.questions[2].when.answers[0]").value("예"));

    FormImportModel.Request sent = model.requests.getFirst();
    assertThat(sent.text()).contains("[연락처1]").doesNotContain("010-2222-3333");
    assertThat(sent.cohort()).startsWith("또래 (출생연도");
    assertThat(w.count("SELECT count(*) FROM fields WHERE event_id = ?")).isEqualTo(fields);
    assertThat(output.getAll())
        .contains("form import ok")
        .contains("questions=3")
        .doesNotContain("비밀문구");
  }

  @Test
  void aNumberReadOffACaptureIsTakenOut() throws Exception {
    model.answer =
        r -> reply("문의 010-9999-8888 총무", question(1, "입금자 이름 a@church.org", "SHORT_TEXT", ""));
    read(w.owner, Map.of("images", List.of(PHOTO, PHOTO)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.notice").value("문의 총무"))
        .andExpect(jsonPath("$.questions[0].label").value("입금자 이름"));
    assertThat(model.requests.getFirst().images()).hasSize(2);
    assertThat(model.requests.getFirst().text()).isEmpty();
  }

  @Test
  void onlyWhoWritesTheFormMayAskAndBadInputNeverReachesTheModel() throws Exception {
    model.answer = r -> reply("");
    read(w.operator("STAFF"), Map.of("text", "이름"))
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    read(w.owner, Map.of("text", "  "))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors[0].field").value("text"));
    read(w.owner, Map.of("text", "가".repeat(10_001))).andExpect(status().isBadRequest());
    read(
            w.owner,
            Map.of("images", List.of(Map.of("mediaType", "image/png", "data", PHOTO.get("data")))))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors[0].field").value("images"));
    w.lifecycle("ENDED");
    read(w.owner, Map.of("text", "이름"))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("EVENT_ENDED"));
    assertThat(model.requests).isEmpty();
    w.lifecycle("ACTIVE");
    read(w.operator("MANAGER"), Map.of("text", "이름")).andExpect(status().isOk());
  }

  @Test
  void failuresAre502AndCountTowardTheDailyLimit(CapturedOutput output) throws Exception {
    read(w.owner, Map.of("text", "비밀질문"))
        .andExpect(status().isBadGateway())
        .andExpect(jsonPath("$.code").value("AI_FAILED"));
    model.answer = r -> reply("");
    read(w.owner, Map.of("text", "질문 없음"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.questions.length()").value(0));
    read(w.owner, Map.of("text", "질문 없음")).andExpect(status().isOk());
    read(w.owner, Map.of("text", "질문 없음"))
        .andExpect(status().isTooManyRequests())
        .andExpect(jsonPath("$.code").value("AI_DAILY_LIMIT"));
    assertThat(model.requests).hasSize(3);
    assertThat(output.getAll()).contains("form import failed").doesNotContain("비밀질문");
  }
}
