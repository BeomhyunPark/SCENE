package app.scene.event.nametag.ai;

import static app.scene.event.nametag.NameTagWorld.write;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.event.nametag.NameTagWorld;
import app.scene.support.PostgresTestcontainer;
import jakarta.servlet.http.Cookie;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Collections;
import java.util.List;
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
import tools.jackson.databind.json.JsonMapper;

/**
 * AI 명찰 초안 (#990, DEC-113 Follow-up §6) with a key set and a fake model: what goes out (no
 * participant data), the schema check of what comes back, who may ask, the daily limit, failures.
 * No test reaches the API.
 */
@SpringBootTest(
    properties = {
      "scene.ai.anthropic-api-key=test-key-not-real",
      "scene.ai.event-daily-limit=4",
      "scene.ai.space-daily-limit=100"
    })
@Import({PostgresTestcontainer.class, NameTagAiHttpIT.Fake.class})
@ExtendWith(OutputCaptureExtension.class)
class NameTagAiHttpIT {

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;
  @Autowired FakeModel model;

  NameTagWorld w;

  static final String JPEG =
      Base64.getEncoder()
          .encodeToString(new byte[] {(byte) 0xff, (byte) 0xd8, (byte) 0xff, 0x1, 0x2});
  static final String CARD = "\"card\":{\"widthMm\":105,\"heightMm\":148}";

  @BeforeEach
  void setUp() throws Exception {
    model.reset();
    w = new NameTagWorld(context, jdbc, json);
  }

  static NameTagModel.Element text(double x, double y, double w, double h, String text) {
    return new NameTagModel.Element(
        "text", x, y, w, h, text, "gothic", 20, 900, "#111111", 0, "center", true, "", "");
  }

  static NameTagModel.Element image(String role) {
    return new NameTagModel.Element(
        "image", 0, 0, 105, 148, "", "", 0, 400, "", 0, "", false, role, "");
  }

  static NameTagModel.Element timetable() {
    return new NameTagModel.Element(
        "timetable", 3, 3, 99, 142, "", "", 6, 400, "#000000", 0, "", false, "", "");
  }

  ResultActions reference(Cookie by, String body) throws Exception {
    return w.mvc.perform(write(post(w.path("/name-tag-template/ai/reference")), by).content(body));
  }

  ResultActions suggest(Cookie by, String body) throws Exception {
    return w.mvc.perform(write(post(w.path("/name-tag-template/ai/suggest")), by).content(body));
  }

  @Test
  void referenceDraftKeepsOnlyElementsInsideTheShapeAndIsNotSaved(CapturedOutput output)
      throws Exception {
    w.mvc
        .perform(get("/api/v1/operator/name-tag-ai").cookie(w.owner))
        .andExpect(jsonPath("$.available").value(true));
    model.answer =
        r ->
            new NameTagModel.Reply(
                List.of(
                    new NameTagModel.Draft(
                        "레퍼런스 따라 만들기",
                        new NameTagModel.Side(
                            "#ffffff",
                            List.of(
                                image("background"),
                                text(5, 50, 95, 10, "{조 역할}"),
                                text(5, 62, 95, 30, "{이름}"),
                                // off the card, an unknown variable, a made-up type: all dropped
                                text(90, 62, 95, 30, "OVERCOME"),
                                text(5, 100, 95, 10, "{전화번호}"),
                                new NameTagModel.Element(
                                    "star", 1, 1, 5, 5, "", "", 0, 400, "", 0, "", false, "", ""))),
                        new NameTagModel.Side("#ffffff", List.of(timetable())))),
                2000,
                1500);

    reference(
            w.owner,
            "{\"images\":[{\"mediaType\":\"image/jpeg\",\"data\":\""
                + JPEG
                + "\"},{\"mediaType\":\"image/jpeg\",\"data\":\""
                + JPEG
                + "\"}],"
                + CARD
                + "}")
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.drafts.length()").value(1))
        .andExpect(jsonPath("$.drafts[0].name").value("레퍼런스 따라 만들기"))
        .andExpect(jsonPath("$.drafts[0].dropped").value(3))
        .andExpect(jsonPath("$.drafts[0].template.card.widthMm").value(105.0))
        .andExpect(jsonPath("$.drafts[0].template.front.elements.length()").value(3))
        .andExpect(jsonPath("$.drafts[0].template.front.elements[0].src").isEmpty())
        .andExpect(jsonPath("$.drafts[0].template.front.elements[0].role").value("background"))
        .andExpect(jsonPath("$.drafts[0].template.front.elements[2].text").value("{이름}"))
        .andExpect(jsonPath("$.drafts[0].template.back.elements[0].type").value("timetable"));

    NameTagModel.ReferenceRequest sent = model.references.getFirst();
    assertThat(sent.images()).hasSize(2);
    assertThat(sent.widthMm()).isEqualTo(105);
    assertThat(sent.toString()).doesNotContain(JPEG);
    // nothing saved, the photos are not logged, the credits are charged
    assertThat(jdbc.queryForObject("SELECT count(*) FROM name_tag_templates", Integer.class))
        .isZero();
    assertThat(output.getAll())
        .contains("name tag ai ok feature=NAME_TAG_REFERENCE")
        .contains("droppedElements=3")
        .doesNotContain(JPEG);
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM ai_usage WHERE event_id = ? AND feature = ?",
                Integer.class,
                w.eventId,
                "NAME_TAG_REFERENCE"))
        .isEqualTo(1);
  }

  @Test
  void suggestSendsOnlyEventWordsAndGivesUpToThreeDrafts() throws Exception {
    // a participant exists: their name must not go out
    jdbc.update(
        """
        INSERT INTO participants (
          id, space_id, event_id, name, phone, phone_hash, phone_last4, created_at, updated_at)
        VALUES (gen_random_uuid(), ?, ?, '박병인', '010-1111-2222', ?, '2222', now(), now())
        """,
        w.spaceId,
        w.eventId,
        "h".repeat(64));
    NameTagModel.Draft one =
        new NameTagModel.Draft(
            "차분한 명조",
            new NameTagModel.Side("#ffffff", List.of(text(5, 62, 95, 30, "{이름}"))),
            new NameTagModel.Side("#ffffff", List.of()));
    NameTagModel.Draft empty =
        new NameTagModel.Draft(
            "빈 초안",
            new NameTagModel.Side("#ffffff", List.of(text(500, 0, 10, 10, "x"))),
            new NameTagModel.Side("#ffffff", List.of()));
    model.answer = r -> new NameTagModel.Reply(List.of(one, empty, one, one, one), 100, 100);

    suggest(w.owner, "{\"theme\":\"OVERCOME\",\"phrase\":\"이기고도 남습니다\"," + CARD + "}")
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.drafts.length()").value(3))
        .andExpect(jsonPath("$.drafts[0].name").value("차분한 명조"));

    NameTagModel.SuggestRequest sent = model.suggests.getFirst();
    assertThat(sent.eventName()).isEqualTo("겨울수련회");
    assertThat(sent.spaceName()).isEqualTo("드림교회");
    assertThat(sent.theme()).isEqualTo("OVERCOME");
    assertThat(sent.toString()).doesNotContain("박병인").doesNotContain("010");
  }

  @Test
  void refusesBadInputWhoMayNotAndFailuresAndTheDailyLimit() throws Exception {
    reference(w.owner, "{" + CARD + "}")
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors[0].field").value("images"));
    reference(
            w.owner,
            "{\"images\":[{\"mediaType\":\"image/png\",\"data\":\"" + JPEG + "\"}]," + CARD + "}")
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors[0].field").value("images"));
    suggest(w.owner, "{\"card\":{\"widthMm\":5,\"heightMm\":148}}")
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors[0].field").value("card"));
    suggest(w.owner, "{\"theme\":\"" + "가".repeat(41) + "\"," + CARD + "}")
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors[0].field").value("theme"));
    suggest(w.operator("Staff", "STAFF"), "{" + CARD + "}").andExpect(status().isForbidden());
    assertThat(model.suggests).isEmpty();

    // the model fails, or answers nothing usable: 502, and the operator keeps the editor
    model.answer =
        r -> {
          throw new IllegalStateException("boom");
        };
    suggest(w.owner, "{" + CARD + "}")
        .andExpect(status().isBadGateway())
        .andExpect(jsonPath("$.code").value("AI_FAILED"));
    model.answer = r -> new NameTagModel.Reply(List.of(), 10, 10);
    suggest(w.owner, "{" + CARD + "}").andExpect(status().isBadGateway());
    model.answer = r -> new NameTagModel.Reply(List.of(), 10, 10);
    suggest(w.owner, "{" + CARD + "}").andExpect(status().isBadGateway());
    suggest(w.owner, "{" + CARD + "}").andExpect(status().isBadGateway());
    // the fifth call of the day for this event
    suggest(w.owner, "{" + CARD + "}")
        .andExpect(status().isTooManyRequests())
        .andExpect(jsonPath("$.code").value("AI_DAILY_LIMIT"));
  }

  static class FakeModel implements NameTagModel {
    final List<ReferenceRequest> references = Collections.synchronizedList(new ArrayList<>());
    final List<SuggestRequest> suggests = Collections.synchronizedList(new ArrayList<>());
    volatile Function<Object, Reply> answer = r -> new Reply(List.of(), 0, 0);

    @Override
    public Reply reference(ReferenceRequest request) throws Failure {
      references.add(request);
      return run(request);
    }

    @Override
    public Reply suggest(SuggestRequest request) throws Failure {
      suggests.add(request);
      return run(request);
    }

    private Reply run(Object request) throws Failure {
      try {
        return answer.apply(request);
      } catch (RuntimeException e) {
        throw new Failure("fake", e);
      }
    }

    void reset() {
      references.clear();
      suggests.clear();
      answer = r -> new Reply(List.of(), 0, 0);
    }
  }

  @TestConfiguration(proxyBeanMethods = false)
  static class Fake {
    @Bean
    @Primary
    FakeModel fakeNameTagModel() {
      return new FakeModel();
    }
  }
}
