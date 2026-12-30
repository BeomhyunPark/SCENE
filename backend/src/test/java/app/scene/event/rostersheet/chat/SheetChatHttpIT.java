package app.scene.event.rostersheet.chat;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.common.web.RequestIdFilter;
import app.scene.support.PostgresTestcontainer;
import jakarta.servlet.http.Cookie;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.UUID;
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
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers;
import org.springframework.session.web.http.SessionRepositoryFilter;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.json.JsonMapper;

/**
 * 시트 AI 채팅 (#856) with a key set and a fake model: what goes out (no private value even when the
 * screen sends one), the check of what comes back, who may ask, the ended event, the daily limit,
 * failures, and nothing in the logs or the sheet. No test reaches the API.
 */
@SpringBootTest(
    properties = {
      "scene.ai.anthropic-api-key=test-key-not-real",
      "scene.ai.event-daily-limit=4",
      "scene.ai.space-daily-limit=100"
    })
@Import({PostgresTestcontainer.class, SheetChatHttpIT.Fake.class})
@ExtendWith(OutputCaptureExtension.class)
class SheetChatHttpIT {

  private static final String CSRF = "csrf-token";

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;
  @Autowired FakeModel model;

  MockMvc mvc;

  @BeforeEach
  void setUp() {
    model.reset();
    mvc =
        MockMvcBuilders.webAppContextSetup(context)
            .addFilters(
                context.getBean(RequestIdFilter.class),
                context.getBean(SessionRepositoryFilter.class))
            .apply(SecurityMockMvcConfigurers.springSecurity())
            .build();
  }

  static SheetChatModel.Reply cells(List<List<String>> rows) {
    return new SheetChatModel.Reply(
        new SheetChatModel.Proposal("CELLS", "셔틀 타는 사람을 셉니다.", "", "", null, rows), 900, 120);
  }

  ResultActions ask(Cookie by, UUID eventId, String body) throws Exception {
    return mvc.perform(
        post("/api/v1/operator/events/" + eventId + "/roster-sheet/chat")
            .cookie(by, new Cookie("XSRF-TOKEN", CSRF))
            .header("X-XSRF-TOKEN", CSRF)
            .contentType(MediaType.APPLICATION_JSON)
            .content(body));
  }

  static String body(String message) {
    return "{\"message\":\"" + message + "\",\"sheet\":" + SheetContextTest.LEAKY + "}";
  }

  @Test
  void proposalComesBackAndPrivateValuesStayOnTheScreen(CapturedOutput output) throws Exception {
    Held e = openEvent();
    String availability =
        mvc.perform(get("/api/v1/operator/sheet-chat").cookie(e.owner))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();
    assertThat(json.readTree(availability).get("available").asBoolean()).isTrue();
    model.answer =
        r -> cells(List.of(List.of("셔틀 인원", "=COUNTIF(G:G,\"*갈 때*\")", "", ""), List.of()));

    ask(e.owner, e.eventId, body("셔틀 타는 사람 수 비밀문구"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.kind").value("CELLS"))
        .andExpect(jsonPath("$.summary").value("셔틀 타는 사람을 셉니다."))
        .andExpect(jsonPath("$.cells.length()").value(1))
        .andExpect(jsonPath("$.cells[0].length()").value(2))
        .andExpect(jsonPath("$.cells[0][1]").value("=COUNTIF(G:G,\"*갈 때*\")"));

    SheetChatModel.Request sent = model.requests.getFirst();
    assertThat(sent.message()).isEqualTo("셔틀 타는 사람 수 비밀문구");
    String outgoing = sent.message() + sent.sheet();
    assertThat(outgoing).contains("C 또래").contains("\"중1\" 2");
    for (String secret : List.of("김철수", "이영희", "010-1234-5678", "비밀 고민", "회비 미납", "땅콩", "서울시")) {
      assertThat(outgoing).doesNotContain(secret);
    }
    // The answer is charged to the space's monthly credits (#857), with no text.
    assertThat(
            jdbc.queryForObject(
                "SELECT input_tokens FROM ai_usage WHERE event_id = ? AND feature = 'SHEET_CHAT'",
                Long.class,
                e.eventId))
        .isEqualTo(900L);
    // Nothing is saved, and neither the ask nor the sheet is logged.
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM event_roster_sheets WHERE event_id = ?",
                Integer.class,
                e.eventId))
        .isZero();
    assertThat(output.getAll())
        .contains("sheet chat ok")
        .contains("kind=CELLS")
        .doesNotContain("비밀문구")
        .doesNotContain("김철수");
  }

  @Test
  void namesAndContactsInTheAskStayHereAndComeBackInTheFormula() throws Exception {
    Held e = openEvent();
    operator(e.spaceId, e.eventId, user("김은혜"), "MANAGER");
    model.answer =
        r ->
            cells(
                List.of(
                    List.of("[사람1] 담당", "=COUNTIF(H:H,\"[사람1]\")"), List.of("[연락처1]", "[사람9]")));

    ask(
            e.owner,
            e.eventId,
            body("은혜 간사 담당 인원 표, 아래에 010-1234-5678")
                .replaceFirst(
                    "\\{",
                    "{\"history\":[{\"ask\":\"김은혜 담당만\",\"kind\":\"ANSWER\",\"summary\":\"김은혜 담당을 셀게요.\"}],"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.cells[0][0]").value("은혜 담당"))
        .andExpect(jsonPath("$.cells[0][1]").value("=COUNTIF(H:H,\"은혜\")"))
        .andExpect(jsonPath("$.cells[1][0]").value("010-1234-5678"))
        .andExpect(jsonPath("$.cells[1][1]").value("[사람9]"));

    SheetChatModel.Request sent = model.requests.getFirst();
    assertThat(sent.message()).isEqualTo("[사람1] 간사 담당 인원 표, 아래에 [연락처1]");
    assertThat(sent.toString()).doesNotContain("은혜", "5678");
  }

  @Test
  void onlyAWriterOfAnOpenEventMayAskAndBadInputNeverReachesTheModel() throws Exception {
    Held e = openEvent();
    model.answer =
        r ->
            new SheetChatModel.Reply(
                new SheetChatModel.Proposal(
                    "COLUMN", "탐", "셔틀", "=IF(G1=\"\",\"\",\"O\")", null, null),
                1,
                1);
    ask(e.owner, e.eventId, body("열로"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.kind").value("COLUMN"))
        .andExpect(jsonPath("$.columnLabel").value("셔틀"));

    UUID staffId = user("Staff");
    member(e.spaceId, staffId, "MEMBER");
    operator(e.spaceId, e.eventId, staffId, "STAFF");
    ask(login(staffId), e.eventId, body("x"))
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    ask(login(user("Stranger")), e.eventId, body("x")).andExpect(status().isNotFound());
    ask(e.owner, e.eventId, body(" "))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors[0].field").value("message"));
    ask(e.owner, e.eventId, "{\"message\":\"x\",\"sheet\":{\"participantRows\":1}}")
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors[0].field").value("sheet"));
    jdbc.update("UPDATE events SET lifecycle_status = 'ENDED' WHERE id = ?", e.eventId);
    ask(e.owner, e.eventId, body("x"))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("EVENT_ENDED"));
    assertThat(model.requests).hasSize(1);
  }

  @Test
  void unusableRepliesFailAndTheDailyLimitHolds() throws Exception {
    Held e = openEvent();
    model.answer = r -> cells(List.of(List.of("a", "b", "c", "d", "e", "f", "g", "h", "i")));
    ask(e.owner, e.eventId, body("넓은 표"))
        .andExpect(status().isBadGateway())
        .andExpect(jsonPath("$.code").value("AI_FAILED"));
    model.answer =
        r ->
            new SheetChatModel.Reply(
                new SheetChatModel.Proposal("SHEET", "", "", "", null, null), 1, 1);
    ask(e.owner, e.eventId, body("x")).andExpect(status().isBadGateway());
    model.answer =
        r -> {
          throw new IllegalStateException("timeout");
        };
    ask(e.owner, e.eventId, body("x")).andExpect(status().isBadGateway());
    model.answer =
        r ->
            new SheetChatModel.Reply(
                new SheetChatModel.Proposal("none", "수식으로 할 수 없어요.", null, null, null, null), 1, 1);
    ask(
            e.owner,
            e.eventId,
            "{\"message\":\"x\",\"retry\":\"=FILTER(A:A) 모르는 함수\",\"sheet\":"
                + SheetContextTest.LEAKY
                + "}")
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.kind").value("NONE"));
    assertThat(model.requests.getLast().retry()).contains("FILTER");
    // Four calls a day for this event in this test.
    ask(e.owner, e.eventId, body("x"))
        .andExpect(status().isTooManyRequests())
        .andExpect(jsonPath("$.code").value("AI_DAILY_LIMIT"));
    assertThat(model.requests).hasSize(4);
  }

  @Test
  void theConversationGoesOutAndAnEditOfATabComesBackStyled() throws Exception {
    Held e = openEvent();
    model.answer =
        r ->
            new SheetChatModel.Reply(
                new SheetChatModel.Proposal(
                    "EDIT_TAB",
                    "머리행을 굵게 했어요.",
                    "",
                    "",
                    "요약",
                    "",
                    List.of(List.of("구분", "인원"), List.of("전체", "=COUNTA(참가자!A:A)")),
                    List.of(new SheetChatModel.Format("A1:B1", true, "#e8f0fe", "", "")),
                    List.of()),
                900,
                120);
    String sheet = SheetContextTest.LEAKY.strip();
    String withTabs = sheet.substring(0, sheet.length() - 1) + ",\"tabs\":[\"요약\"]}";
    String body =
        "{\"message\":\"디자인도 예쁘게\",\"sheet\":"
            + withTabs
            + ",\"history\":[{\"ask\":\"요약 탭 추천해줘\",\"kind\":\"TAB\",\"summary\":\"요약 탭이에요.\","
            + "\"tabName\":\"요약\",\"applied\":true}],"
            + "\"tabs\":[{\"name\":\"요약\",\"cells\":[[\"구분\",\"인원\"]]}]}";

    ask(e.owner, e.eventId, body)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.kind").value("EDIT_TAB"))
        .andExpect(jsonPath("$.tabName").value("요약"))
        .andExpect(jsonPath("$.formats[0].range").value("A1:B1"))
        .andExpect(jsonPath("$.formats[0].fill").value("#e8f0fe"));
    SheetChatModel.Request sent = model.requests.getFirst();
    assertThat(sent.history()).hasSize(1);
    assertThat(sent.history().getFirst().applied()).isTrue();
    assertThat(sent.tabs().getFirst().name()).isEqualTo("요약");

    ask(e.owner, e.eventId, body.replace("\"kind\":\"TAB\"", "\"kind\":\"DROP\""))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors[0].field").value("history"));
  }

  @Test
  void aTabProposalComesBackNamedAndUsedUpCreditsStopTheCall() throws Exception {
    Held e = openEvent();
    model.answer =
        r ->
            new SheetChatModel.Reply(
                new SheetChatModel.Proposal(
                    "TAB",
                    "차량 배정표를 만듭니다.",
                    null,
                    null,
                    " 차량 배정 ",
                    List.of(List.of("차량", "인원"), List.of("1호차", "=COUNTIF(참가자!G:G,\"1호차\")"))),
                10,
                10);
    String body =
        "{\"message\":\"차량 배정표 탭 만들어줘\",\"sheet\":"
            + SheetContextTest.LEAKY.replace("\"samples\"", "\"tabs\":[\"예산\"],\"samples\"")
            + "}";
    ask(e.owner, e.eventId, body)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.kind").value("TAB"))
        .andExpect(jsonPath("$.tabName").value("차량 배정"))
        .andExpect(jsonPath("$.cells[1][1]").value("=COUNTIF(참가자!G:G,\"1호차\")"));
    assertThat(model.requests.getLast().sheet()).contains("다른 탭: 예산");

    model.answer =
        r ->
            new SheetChatModel.Reply(
                new SheetChatModel.Proposal("TAB", "", null, null, "a!b", List.of(List.of("x"))),
                1,
                1);
    ask(e.owner, e.eventId, body).andExpect(status().isBadGateway());

    jdbc.update(
        "INSERT INTO ai_credit_limits (space_id, monthly_credits) VALUES (?, 0)", e.spaceId);
    int asked = model.requests.size();
    ask(e.owner, e.eventId, body)
        .andExpect(status().isTooManyRequests())
        .andExpect(jsonPath("$.code").value("AI_CREDITS_EXHAUSTED"));
    assertThat(model.requests).hasSize(asked);
  }

  // --- fixture ---

  private Cookie login(UUID userId) throws Exception {
    Cookie cookie =
        mvc.perform(
                post("/api/v1/operator/auth/login")
                    .cookie(new Cookie("XSRF-TOKEN", CSRF))
                    .header("X-XSRF-TOKEN", CSRF)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"userId\":\"" + userId + "\"}"))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getCookie("SCENE_SESSION");
    assertThat(cookie).isNotNull();
    return cookie;
  }

  private Held openEvent() throws Exception {
    UUID spaceId = UUID.randomUUID();
    jdbc.update("INSERT INTO spaces (id, name) VALUES (?, 'Home')", spaceId);
    UUID ownerId = user("Owner");
    member(spaceId, ownerId, "OWNER");
    Cookie owner = login(ownerId);
    String created =
        mvc.perform(
                post("/api/v1/operator/spaces/" + spaceId + "/events")
                    .cookie(owner, new Cookie("XSRF-TOKEN", CSRF))
                    .header("X-XSRF-TOKEN", CSRF)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"name\":\"행사\"}"))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    UUID eventId = UUID.fromString(json.readTree(created).get("eventId").asString());
    return new Held(spaceId, eventId, owner);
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

  private void operator(UUID spaceId, UUID eventId, UUID userId, String role) {
    jdbc.update(
        "INSERT INTO event_users (space_id, event_id, user_id, role) VALUES (?, ?, ?, ?)",
        spaceId,
        eventId,
        userId,
        role);
  }

  private record Held(UUID spaceId, UUID eventId, Cookie owner) {}

  static class FakeModel implements SheetChatModel {
    final List<Request> requests = Collections.synchronizedList(new ArrayList<>());
    volatile Function<Request, Reply> answer = r -> cells(List.of(List.of("x")));

    @Override
    public Reply propose(Request request) throws Failure {
      requests.add(request);
      try {
        return answer.apply(request);
      } catch (RuntimeException e) {
        throw new Failure("fake", e);
      }
    }

    void reset() {
      requests.clear();
      answer = r -> cells(List.of(List.of("x")));
    }
  }

  @TestConfiguration(proxyBeanMethods = false)
  static class Fake {
    @Bean
    @Primary
    FakeModel fakeSheetChatModel() {
      return new FakeModel();
    }
  }
}
