package app.scene.event.schedule;

import static app.scene.event.schedule.ScheduleFixture.write;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.event.form.importer.FormImportModel;
import app.scene.event.planimport.EventPlanModel;
import app.scene.event.schedule.ScheduleFixture.World;
import app.scene.support.PostgresTestcontainer;
import jakarta.servlet.http.Cookie;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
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
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * 기획서로 행사 만들기 (DEC-191) with a key set and a fake model: what goes out, what comes back one by one,
 * who may ask, the space's limits, failures, and that nothing is saved or logged. It sits here to
 * share the context of {@link ScheduleAiFakes}; the check of each item is {@code PlanReadingTest}.
 */
@SpringBootTest(
    properties = {
      "scene.ai.anthropic-api-key=test-key-not-real",
      "scene.ai.event-daily-limit=3",
      "scene.ai.space-daily-limit=100"
    })
@Import({PostgresTestcontainer.class, ScheduleAiFakes.class})
@ExtendWith(OutputCaptureExtension.class)
class EventPlanHttpIT {

  private static final Map<String, String> PAGE =
      Map.of("mediaType", "image/jpeg", "data", SchedulePasteHttpIT.JPEG);

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;
  @Autowired ScheduleAiFakes.FakePlan model;

  ScheduleFixture f;
  World w;

  @BeforeEach
  void setUp() throws Exception {
    model.reset();
    f = new ScheduleFixture(context, jdbc, json);
    w = f.world();
  }

  ResultActions read(UUID spaceId, Cookie by, Object body) throws Exception {
    return f.mvc.perform(
        write(post("/api/v1/operator/spaces/" + spaceId + "/event-plan/stream"), by)
            .content(f.json(body)));
  }

  ResultActions read(Object body) throws Exception {
    return read(w.spaceId, w.owner, body);
  }

  static String text(ResultActions answer) throws Exception {
    return answer
        .andExpect(status().isOk())
        .andReturn()
        .getResponse()
        .getContentAsString(StandardCharsets.UTF_8);
  }

  static EventPlanModel.Info info() {
    return new EventPlanModel.Info(
        "2026 가을 나들이", "OTHER", "2026-10-03", "2026-10-03", 1, "", "", "", 0L, "");
  }

  int inSpace(String sql) {
    Integer count = jdbc.queryForObject(sql, Integer.class, w.spaceId);
    return count == null ? 0 : count;
  }

  @Test
  void aPlanComesBackOneByOneAndNothingIsSaved(CapturedOutput output) throws Exception {
    int events = inSpace("SELECT count(*) FROM events WHERE space_id = ?");
    model.items =
        List.of(
            info(),
            new EventPlanModel.Row(1, "09:00", "", "모임", "", "인도 [이름1] 집사", "MOVE", 2),
            new EventPlanModel.Todo("도시락 주문", "", "2026-09-26", null, 2),
            new EventPlanModel.Question(
                new FormImportModel.Question(
                    1,
                    "이름",
                    "",
                    "SHORT_TEXT",
                    true,
                    List.of(),
                    false,
                    "NAME",
                    List.of(),
                    0,
                    List.of()),
                1));

    String answer = text(read(Map.of("images", List.of(PAGE, PAGE), "text", "")));

    assertThat(answer.lines().filter(line -> line.startsWith("event: ")))
        .containsExactly(
            "event: info",
            "event: schedule",
            "event: task",
            "event: question",
            "event: form",
            "event: done");
    assertThat(answer)
        .contains("\"startDate\":\"2026-10-03\"")
        .contains("인도 [이름1] 집사")
        .contains("\"daysBefore\":7")
        .contains("\"use\":\"NAME\"");
    assertThat(model.requests.getFirst().pages()).hasSize(2);
    assertThat(inSpace("SELECT count(*) FROM events WHERE space_id = ?")).isEqualTo(events);
    assertThat(output.getAll())
        .contains("event plan ok")
        .contains("pages=2")
        .doesNotContain("가을 나들이")
        .doesNotContain("도시락 주문");

    // Charged to the space with no event, and the usage list still shows it.
    JsonNode usage = f.read("/api/v1/operator/ai-usage?spaceId=" + w.spaceId, w.owner);
    assertThat(usage.get("items")).hasSize(1);
    assertThat(usage.get("items").get(0).get("feature").asString()).isEqualTo("EVENT_PLAN");
    assertThat(usage.get("items").get(0).get("eventName").isNull()).isTrue();
    assertThat(usage.get("balance").get("used").asLong()).isPositive();
  }

  @Test
  void aContactTheScreenMissedDoesNotGoOut() throws Exception {
    model.items = List.of(info());
    text(read(Map.of("text", "총괄 [이름1] [연락처1], 버스 010-2222-3333")));
    assertThat(model.requests.getFirst().text()).isEqualTo("총괄 [이름1] [연락처1], 버스");
  }

  @Test
  void onlyWhoMayCreateAnEventMayAskAndBadInputNeverReachesTheModel() throws Exception {
    model.items = List.of(info());
    read(w.spaceId, w.operator("MANAGER"), Map.of("text", "기획서"))
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    read(f.world().spaceId, w.owner, Map.of("text", "기획서")).andExpect(status().isNotFound());
    read(Map.of("text", "  "))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors[0].field").value("text"));
    read(Map.of("text", "가".repeat(30_001))).andExpect(status().isBadRequest());
    read(Map.of("images", Collections.nCopies(21, PAGE)))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors[0].field").value("images"));
    assertThat(model.requests).isEmpty();
    text(read(Map.of("images", Collections.nCopies(20, PAGE))));
  }

  @Test
  void aFailureIsAProblemAtFirstAndAnEventAfterTheFirstItem(CapturedOutput output)
      throws Exception {
    model.failure = "비밀 없이";
    read(Map.of("text", "비밀기획"))
        .andExpect(status().isBadGateway())
        .andExpect(jsonPath("$.code").value("AI_FAILED"));
    model.items = List.of(info());
    assertThat(text(read(Map.of("text", "비밀기획"))))
        .contains("event: info", "event: failed", "AI_FAILED")
        .doesNotContain("event: form", "event: done");
    model.reset();
    // An answer with nothing in it is no plan.
    read(Map.of("text", "비밀기획")).andExpect(status().isBadGateway());
    assertThat(output.getAll()).contains("event plan failed").doesNotContain("비밀기획");
  }

  @Test
  void theSpacesDayEnds() throws Exception {
    model.items = List.of(info());
    text(read(Map.of("text", "기획서")));
    jdbc.update(
        "UPDATE ai_daily_calls SET calls = 100 WHERE scope_id = ? AND feature = 'EVENT_PLAN'",
        w.spaceId);
    read(Map.of("text", "기획서"))
        .andExpect(status().isTooManyRequests())
        .andExpect(jsonPath("$.code").value("AI_DAILY_LIMIT"))
        .andExpect(jsonPath("$.scope").value("SPACE"));
  }
}
