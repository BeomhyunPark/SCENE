package app.scene.event.design.ai;

import static app.scene.event.nametag.NameTagWorld.write;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.event.nametag.NameTagWorld;
import app.scene.support.PostgresTestcontainer;
import jakarta.servlet.http.Cookie;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.Collections;
import java.util.List;
import javax.imageio.ImageIO;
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
 * AI 디자인 (DEC-190) with both keys set and fakes for the two models: the steps, what goes to the
 * picture model, 고치기, who may, the daily limit and failures. No test reaches either API.
 */
@SpringBootTest(
    properties = {
      "scene.ai.anthropic-api-key=test-key-not-real",
      "scene.ai.image.openai-api-key=test-key-not-real",
      "scene.ai.event-daily-limit=8",
      "scene.ai.space-daily-limit=100"
    })
@Import({PostgresTestcontainer.class, EventDesignAiHttpIT.Fake.class})
@ExtendWith(OutputCaptureExtension.class)
class EventDesignAiHttpIT {

  static final String LAID =
      Base64.getEncoder().encodeToString(new byte[] {(byte) 0xff, (byte) 0xd8, (byte) 0xff, 9});

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;
  @Autowired FakeWriter writer;
  @Autowired FakePainter painter;

  NameTagWorld w;

  @BeforeEach
  void setUp() throws Exception {
    writer.reset(json);
    painter.reset();
    w = new NameTagWorld(context, jdbc, json);
    jdbc.update(
        "UPDATE events SET place = '가평 푸른숲수련원', start_date = '2027-02-25', end_date = '2027-02-27'"
            + " WHERE id = ?",
        w.eventId);
  }

  String drafts() {
    return w.path("/design-ai/drafts");
  }

  ResultActions send(Cookie by, String rest, String body) throws Exception {
    return w.mvc.perform(write(post(drafts() + rest), by).content(body));
  }

  JsonNode read(ResultActions result) throws Exception {
    return json.readTree(
        result.andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
  }

  String start(String body) throws Exception {
    return read(send(w.owner, "", body)).at("/drafts/0/draftId").asString();
  }

  /** The draft with its poster done. */
  String poster() throws Exception {
    String id = start("{\"wish\":\"시원하게\"}");
    read(send(w.owner, "/" + id + "/next", "{}"));
    read(send(w.owner, "/" + id + "/next", "{}"));
    return id;
  }

  @Test
  void oneLineBecomesThreeDraftsThatGoOnOneStepAtATime(CapturedOutput output) throws Exception {
    w.mvc
        .perform(get("/api/v1/operator/design-ai").cookie(w.owner))
        .andExpect(jsonPath("$.available").value(true));
    JsonNode made =
        read(send(w.owner, "", "{\"wish\":\"대충 예쁘게 010-1234-5678\",\"verse\":\"시 46:10\"}"));
    assertThat(made.get("drafts").size()).isEqualTo(3);
    assertThat(made.at("/facts/event").asString()).isEqualTo("겨울수련회");
    assertThat(made.at("/facts/dates").asString()).isEqualTo("2.25 – 27");
    assertThat(made.at("/facts/church").asString()).isEqualTo("드림교회");
    assertThat(made.at("/drafts/0/title").asString()).isEqualTo("첫째 빛");
    assertThat(made.at("/drafts/0/portrait").asBoolean()).isFalse();
    assertThat(made.at("/drafts/0").has("prompt")).isFalse();
    DesignWriter.BriefRequest brief = writer.briefs.getFirst();
    assertThat(brief.wish()).contains("대충 예쁘게").doesNotContain("5678");
    assertThat(brief.facts().place()).isEqualTo("가평 푸른숲수련원");

    String id = made.at("/drafts/0/draftId").asString();
    w.mvc
        .perform(get(drafts() + "/" + id + "/portrait.jpg").cookie(w.owner))
        .andExpect(status().isNotFound());
    JsonNode painted = read(send(w.owner, "/" + id + "/next", "{}"));
    assertThat(painted.get("portrait").asBoolean()).isTrue();
    assertThat(painted.get("letters").isNull()).isTrue();
    w.mvc
        .perform(get(drafts() + "/" + id + "/portrait.jpg").cookie(w.owner))
        .andExpect(status().isOk())
        .andExpect(content().contentType("image/jpeg"))
        .andExpect(content().bytes(FakePainter.jpeg("portrait".length())));
    JsonNode laid = read(send(w.owner, "/" + id + "/next", "{}"));
    assertThat(laid.at("/letters/poster/0/text").asString()).isEqualTo("첫째 빛");
    // the poster is done: nothing more is asked of any model
    read(send(w.owner, "/" + id + "/next", "{}"));
    assertThat(painter.requests).hasSize(1);
    assertThat(writer.letters).hasSize(1);

    // the card, the banner, the signs and the booklet each have a picture, painted in one step
    w.mvc
        .perform(get(drafts() + "/" + id + "/sign.jpg").cookie(w.owner))
        .andExpect(status().isNotFound());
    JsonNode wide = read(send(w.owner, "/" + id + "/next", "{\"wide\":true}"));
    for (String picture : List.of("landscape", "banner", "sign", "cover")) {
      assertThat(wide.get(picture).asBoolean()).isTrue();
      w.mvc
          .perform(get(drafts() + "/" + id + "/" + picture + ".jpg").cookie(w.owner))
          .andExpect(content().bytes(FakePainter.jpeg(picture.length())));
    }
    assertThat(wide.get("wideLetters").isNull()).isTrue();
    assertThat(painter.requests).hasSize(5);
    // the wide pictures follow the poster's
    assertThat(painter.requests.subList(1, 5))
        .filteredOn(request -> request.shape() != DesignPainter.Shape.COVER)
        .hasSize(3)
        .allSatisfy(
            request ->
                assertThat(request.reference()).isEqualTo(FakePainter.jpeg("portrait".length())));
    // the cover is asked for over the open spread, which has the poster on its right
    assertThat(painter.request(DesignPainter.Shape.COVER).reference())
        .isEqualTo(DesignSpread.of(FakePainter.jpeg("portrait".length())));
    assertThat(painter.scene(DesignPainter.Shape.BANNER)).contains("Boats from end to end");
    assertThat(painter.scene(DesignPainter.Shape.SIGN)).contains("Boats in the corners");
    // the banner's words are laid looking at its own picture
    wide = read(send(w.owner, "/" + id + "/next", "{\"wide\":true}"));
    assertThat(writer.letters.getLast().banner()).isEqualTo(FakePainter.jpeg("banner".length()));
    assertThat(wide.at("/wideLetters/banner/0/slot").asString()).isEqualTo("title");

    // the picture model never gets the event's words, and no log has them
    for (DesignPainter.Request request : painter.requests) {
      assertThat(request.scene())
          .contains("no text")
          .doesNotContain("겨울수련회")
          .doesNotContain("드림교회")
          .doesNotContain("가평")
          .doesNotContain("2027");
    }
    assertThat(output.getAll())
        .contains("design ai ok step=brief")
        .contains("design ai ok step=paint PORTRAIT")
        .doesNotContain("대충 예쁘게")
        .doesNotContain("paper boat");
    assertThat(
            jdbc.queryForList(
                "SELECT feature || ' ' || count(*) FROM ai_usage WHERE event_id = ?"
                    + " GROUP BY feature ORDER BY feature",
                String.class,
                w.eventId))
        .containsExactly("DESIGN_BRIEF 1", "DESIGN_LETTERS 2", "DESIGN_PICTURE 5");
  }

  @Test
  void theOperatorsThemeIsTheTitleOfEveryDraft() throws Exception {
    JsonNode made = read(send(w.owner, "", "{\"theme\":\"모든 것을 새롭게\"}"));
    for (JsonNode draft : made.get("drafts")) {
      assertThat(draft.get("title").asString()).isEqualTo("모든 것을 새롭게");
    }
  }

  @Test
  void aFixOfTheLettersKeepsThePictureAndAFixOfThePictureRepaintsIt() throws Exception {
    String id = poster();
    String bigger = start("{\"from\":\"" + id + "\",\"wish\":\"날짜를 더 크게\"}");
    assertThat(bigger).isNotEqualTo(id);
    JsonNode laid = read(send(w.owner, "/" + bigger + "/next", "{}"));
    assertThat(laid.get("letters").isObject()).isTrue();
    assertThat(painter.requests).hasSize(1);
    DesignWriter.LettersRequest asked = writer.letters.getLast();
    assertThat(asked.wish()).isEqualTo("날짜를 더 크게");
    assertThat(asked.before()).contains("poster");

    writer.repaint = true;
    String night = start("{\"from\":\"" + id + "\",\"wish\":\"밤으로\"}");
    JsonNode painted = read(send(w.owner, "/" + night + "/next", "{}"));
    assertThat(painted.get("portrait").asBoolean()).isTrue();
    assertThat(painted.get("letters").isNull()).isTrue();
    assertThat(painter.requests.getLast().reference())
        .isEqualTo(FakePainter.jpeg("portrait".length()));
    assertThat(painter.requests.getLast().scene()).startsWith("Repaint").contains("night");

    send(w.owner, "", "{\"from\":\"" + id + "\",\"wish\":\" \"}")
        .andExpect(status().isBadRequest());
    String bare = start("{}");
    send(w.owner, "", "{\"from\":\"" + bare + "\",\"wish\":\"크게\"}")
        .andExpect(status().isConflict());
  }

  @Test
  void theScreenMayHaveTheLettersLaidAgainTwice() throws Exception {
    String id = poster();
    String body = "{\"picture\":\"" + LAID + "\",\"notes\":[\"dates가 겹친다.\"]}";
    read(send(w.owner, "/" + id + "/letters", body));
    read(send(w.owner, "/" + id + "/letters", body));
    read(send(w.owner, "/" + id + "/letters", body));
    assertThat(writer.letters).hasSize(3);
    assertThat(writer.letters.getLast().notes()).containsExactly("dates가 겹친다.");
    assertThat(writer.letters.getLast().laid()).hasSize(4);
    send(w.owner, "/" + id + "/letters", "{\"picture\":\"AAAA\",\"notes\":[\"x\"]}")
        .andExpect(status().isBadRequest());
    send(w.owner, "/" + id + "/letters", "{\"picture\":\"" + LAID + "\",\"notes\":[]}")
        .andExpect(status().isBadRequest());
  }

  @Test
  void theOperatorMovesTheWordsByHandWithoutAnyModel() throws Exception {
    String id = poster();
    int asked = writer.letters.size();
    String title =
        "{\"slot\":\"title\",\"text\":\"다른 제목\",\"x\":%d,\"y\":400,\"size\":210,"
            + "\"font\":\"brush\",\"weight\":400,\"color\":\"#ff0000\",\"align\":\"left\"}";
    String poster = "{\"poster\":[" + title.formatted(120) + ",{\"slot\":\"phone\",\"size\":40}]}";
    JsonNode saved = read(place(id, poster)).at("/drafts/0");
    assertThat(saved.at("/letters/own").asBoolean()).isTrue();
    assertThat(saved.at("/letters/palette").isObject()).isTrue();
    assertThat(saved.at("/letters/poster").size()).isEqualTo(1);
    assertThat(saved.at("/letters/poster/0/x").asDouble()).isEqualTo(120);
    assertThat(saved.at("/letters/poster/0/color").asString()).isEqualTo("#ff0000");
    // the words stay the event's: only where they stand is the operator's
    assertThat(saved.at("/letters/poster/0/text").asString()).isEqualTo("첫째 빛");
    assertThat(saved.at("/working").asBoolean()).isFalse();

    read(send(w.owner, "/" + id + "/next", "{\"wide\":true}"));
    JsonNode wide = read(send(w.owner, "/" + id + "/next", "{\"wide\":true}"));
    int laid = writer.letters.size();
    String one = "[" + title.formatted(300) + "]";
    JsonNode all =
        read(place(
                id,
                "{\"poster\":%s,\"card\":%s,\"tag\":%s,\"banner\":%s}"
                    .formatted(one, one, one, one)))
            .at("/drafts/0/wideLetters");
    assertThat(all.at("/banner/0/x").asDouble()).isEqualTo(300);
    assertThat(all.get("bannerY")).isEqualTo(wide.at("/wideLetters/bannerY"));
    assertThat(all.has("bannerColor")).isFalse();
    assertThat(all.get("own").asBoolean()).isTrue();
    assertThat(asked).isEqualTo(1);
    assertThat(writer.letters).hasSize(laid);

    place(id, "{\"poster\":[]}").andExpect(status().isBadRequest());
    place(id, "[]").andExpect(status().isBadRequest());
    place(start("{}"), poster).andExpect(status().isConflict());
    w.mvc
        .perform(
            write(put(drafts() + "/" + id + "/letters"), w.operator("Staff", "STAFF"))
                .content(poster))
        .andExpect(status().isForbidden());
  }

  private ResultActions place(String id, String body) throws Exception {
    return w.mvc.perform(write(put(drafts() + "/" + id + "/letters"), w.owner).content(body));
  }

  @Test
  void aStepAtWorkIsNotStartedTwiceAndAnOldClaimIsTakenOver() throws Exception {
    String id = start("{}");
    jdbc.update("UPDATE event_design_drafts SET working_since = now() WHERE id = ?::uuid", id);
    send(w.owner, "/" + id + "/next", "{}")
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("CONCURRENT_MODIFICATION"));
    w.mvc
        .perform(get(drafts()).cookie(w.owner))
        .andExpect(jsonPath("$.drafts[0].working").value(true));
    assertThat(painter.requests).isEmpty();
    jdbc.update(
        "UPDATE event_design_drafts SET working_since = now() - interval '3 minutes'"
            + " WHERE id = ?::uuid",
        id);
    assertThat(read(send(w.owner, "/" + id + "/next", "{}")).get("portrait").asBoolean()).isTrue();
  }

  @Test
  void aFailedStepLeavesTheDraftToGoOnFrom() throws Exception {
    String id = start("{}");
    painter.fail = true;
    send(w.owner, "/" + id + "/next", "{}")
        .andExpect(status().isBadGateway())
        .andExpect(jsonPath("$.code").value("AI_FAILED"));
    painter.fail = false;
    assertThat(read(send(w.owner, "/" + id + "/next", "{}")).get("portrait").asBoolean()).isTrue();
    writer.fail = true;
    send(w.owner, "/" + id + "/next", "{}").andExpect(status().isBadGateway());
    send(w.owner, "", "{}").andExpect(status().isBadGateway());
    writer.fail = false;
    assertThat(read(send(w.owner, "/" + id + "/next", "{}")).get("letters").isObject()).isTrue();
  }

  @Test
  void onlyThePictureThatFailedIsPaintedAgain() throws Exception {
    String id = poster();
    painter.broken = DesignPainter.Shape.SIGN;
    send(w.owner, "/" + id + "/next", "{\"wide\":true}")
        .andExpect(status().isBadGateway())
        .andExpect(jsonPath("$.code").value("AI_FAILED"));
    JsonNode left = read(w.mvc.perform(get(drafts()).cookie(w.owner))).at("/drafts/0");
    assertThat(left.get("landscape").asBoolean()).isTrue();
    assertThat(left.get("banner").asBoolean()).isTrue();
    assertThat(left.get("sign").asBoolean()).isFalse();
    assertThat(left.get("working").asBoolean()).isFalse();
    painter.broken = null;
    painter.requests.clear();
    JsonNode painted = read(send(w.owner, "/" + id + "/next", "{\"wide\":true}"));
    assertThat(painted.get("sign").asBoolean()).isTrue();
    assertThat(painter.requests).hasSize(1);
  }

  @Test
  void aBookletWithoutItsCoverDoesNotStopTheDesign() throws Exception {
    String id = poster();
    painter.broken = DesignPainter.Shape.COVER;
    JsonNode painted = read(send(w.owner, "/" + id + "/next", "{\"wide\":true}"));
    assertThat(painted.get("sign").asBoolean()).isTrue();
    assertThat(painted.get("cover").asBoolean()).isFalse();
    w.mvc
        .perform(get(drafts() + "/" + id + "/cover.jpg").cookie(w.owner))
        .andExpect(status().isNotFound());
    painter.requests.clear();
    JsonNode laid = read(send(w.owner, "/" + id + "/next", "{\"wide\":true}"));
    assertThat(laid.get("wideLetters").isObject()).isTrue();
    assertThat(painter.requests).isEmpty();
  }

  @Test
  void theChosenOneStaysWhenOldDraftsAreCleared() throws Exception {
    String id = start("{}");
    w.mvc
        .perform(write(put(drafts() + "/" + id + "/chosen"), w.owner))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.drafts[0].draftId").value(id))
        .andExpect(jsonPath("$.drafts[0].chosen").value(true))
        .andExpect(jsonPath("$.drafts[1].chosen").value(false));
    for (int i = 0; i < 5; i++) {
      start("{}");
    }
    JsonNode left = read(w.mvc.perform(get(drafts()).cookie(w.owner)));
    assertThat(left.get("drafts").size()).isEqualTo(EventDesignAi.KEEP + 1);
    assertThat(left.get("drafts").toString()).contains(id);
  }

  @Test
  void whoMayAndTheDailyLimit() throws Exception {
    Cookie staff = w.operator("Staff", "STAFF");
    w.mvc.perform(get(drafts()).cookie(staff)).andExpect(status().isForbidden());
    send(staff, "", "{}").andExpect(status().isForbidden());
    String id = start("{}");
    // another event's draft is not found here
    NameTagWorld other = new NameTagWorld(context, jdbc, json);
    other
        .mvc
        .perform(
            write(post(other.path("/design-ai/drafts/" + id + "/next")), other.owner).content("{}"))
        .andExpect(status().isNotFound());
    send(w.owner, "", "{\"wish\":\"" + "가".repeat(301) + "\"}").andExpect(status().isBadRequest());
    send(w.owner, "", "{\"theme\":3}").andExpect(status().isBadRequest());
    for (int i = 0; i < 7; i++) {
      start("{}");
    }
    send(w.owner, "", "{}")
        .andExpect(status().isTooManyRequests())
        .andExpect(jsonPath("$.code").value("AI_DAILY_LIMIT"));
    jdbc.update("UPDATE events SET lifecycle_status = 'ARCHIVED' WHERE id = ?", w.eventId);
    send(w.owner, "", "{}")
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("EVENT_ARCHIVED"));
    w.mvc.perform(get(drafts()).cookie(w.owner)).andExpect(status().isOk());
  }

  static class FakeWriter implements DesignWriter {
    final List<BriefRequest> briefs = Collections.synchronizedList(new ArrayList<>());
    final List<LettersRequest> letters = Collections.synchronizedList(new ArrayList<>());
    volatile boolean repaint;
    volatile boolean fail;
    JsonMapper json;

    void reset(JsonMapper mapper) {
      briefs.clear();
      letters.clear();
      repaint = false;
      fail = false;
      json = mapper;
    }

    @Override
    public Brief brief(BriefRequest request) throws Failure {
      refuse();
      briefs.add(request);
      List<Idea> ideas = new ArrayList<>();
      for (String title : List.of("첫째 빛", "둘째 빛", "셋째 빛", "넷째 빛")) {
        ideas.add(
            new Idea(
                title,
                "A paper boat for 겨울수련회 드림교회 in 2027",
                "Many paper boats, 가평",
                "Boats from end to end, 가평",
                "Boats in the corners, 가평"));
      }
      return new Brief(ideas, 1000, 900);
    }

    @Override
    public Fix fix(FixRequest request) throws Failure {
      refuse();
      return repaint
          ? new Fix(
              "",
              true,
              "Make it night",
              "Boats at night",
              "Night from end to end",
              "Night in the corners",
              "",
              1000,
              200)
          : new Fix("", false, "", "", "", "", "", 1000, 200);
    }

    @Override
    public Letters letters(LettersRequest request) throws Failure {
      refuse();
      letters.add(request);
      String slots =
          "[{\"slot\":\"title\",\"text\":\""
              + request.title()
              + "\",\"x\":80,\"y\":300,\"size\":200}]";
      return new Letters(
          json.readTree(
              request.wide()
                  ? "{\"card\":" + slots + ",\"tag\":" + slots + ",\"banner\":" + slots + "}"
                  : "{\"font\":\"brush\",\"poster\":" + slots + "}"),
          2000,
          700);
    }

    private void refuse() throws Failure {
      if (fail) {
        throw new Failure("fake");
      }
    }
  }

  static class FakePainter implements DesignPainter {
    final List<Request> requests = Collections.synchronizedList(new ArrayList<>());
    volatile boolean fail;
    volatile Shape broken;

    private static final byte[] PICTURE = picture();

    private static byte[] picture() {
      ByteArrayOutputStream bytes = new ByteArrayOutputStream();
      try {
        ImageIO.write(new BufferedImage(17, 24, BufferedImage.TYPE_INT_RGB), "jpeg", bytes);
      } catch (IOException e) {
        throw new UncheckedIOException(e);
      }
      return bytes.toByteArray();
    }

    /** One picture per shape, told apart by the length of its name. */
    static byte[] jpeg(int number) {
      byte[] own = Arrays.copyOf(PICTURE, PICTURE.length + 1);
      own[PICTURE.length] = (byte) number;
      return own;
    }

    void reset() {
      requests.clear();
      fail = false;
      broken = null;
    }

    Request request(Shape shape) {
      return requests.stream()
          .filter(request -> request.shape() == shape)
          .findFirst()
          .orElseThrow();
    }

    String scene(Shape shape) {
      return request(shape).scene();
    }

    @Override
    public Painting paint(Request request) throws Failure {
      if (fail || request.shape() == broken) {
        throw new Failure("fake");
      }
      requests.add(request);
      return new Painting(jpeg(request.shape().name().length()), 100, 1500);
    }
  }

  @TestConfiguration(proxyBeanMethods = false)
  static class Fake {
    @Bean
    @Primary
    FakeWriter fakeDesignWriter() {
      return new FakeWriter();
    }

    @Bean
    @Primary
    FakePainter fakeDesignPainter() {
      return new FakePainter();
    }
  }
}
