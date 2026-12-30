package app.scene.event.question;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.common.web.RequestIdFilter;
import app.scene.event.question.AnswerDraftModel.Reply;
import app.scene.event.question.AnswerDraftModel.Request;
import app.scene.event.question.AnswerDraftModel.Source;
import app.scene.support.MovableClock;
import app.scene.support.PostgresTestcontainer;
import jakarta.servlet.http.Cookie;
import java.time.Instant;
import java.util.ArrayList;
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

/**
 * "AI로 답변 쓰기" (DEC-188) with a key set and a fake model: what goes out, what comes back, who may
 * ask, and what never goes. No test reaches the API.
 */
@SpringBootTest(
    properties = {
      "scene.ai.anthropic-api-key=test-key-not-real",
      "scene.ai.event-daily-limit=2",
      "scene.ai.space-daily-limit=100"
    })
@Import({PostgresTestcontainer.class, MovableClock.Config.class, AnswerDraftHttpIT.Fake.class})
@ExtendWith(OutputCaptureExtension.class)
class AnswerDraftHttpIT {

  private static final String CSRF = "csrf-token";

  /** 2027-01-07 00:00 in Korea. */
  private static final Instant START = Instant.parse("2027-01-06T15:00:00Z");

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;
  @Autowired FakeModel model;
  @Autowired MovableClock clock;

  MockMvc mvc;
  UUID spaceId;
  UUID eventId;
  Cookie owner;
  UUID asker;

  @BeforeEach
  void setUp() throws Exception {
    model.reset();
    clock.travelTo(START);
    mvc =
        MockMvcBuilders.webAppContextSetup(context)
            .addFilters(
                context.getBean(RequestIdFilter.class),
                context.getBean(SessionRepositoryFilter.class))
            .apply(SecurityMockMvcConfigurers.springSecurity())
            .build();
    spaceId = UUID.randomUUID();
    jdbc.update("INSERT INTO spaces (id, name) VALUES (?, 'Home')", spaceId);
    owner = login(member("OWNER"));
    String created =
        body(
            write(
                post("/api/v1/operator/spaces/" + spaceId + "/events"),
                owner,
                "{\"name\":\"겨울 행사\"}"));
    eventId = UUID.fromString(json.readTree(created).get("eventId").asString());
    jdbc.update(
        "UPDATE events SET lifecycle_status = 'ACTIVE', place = '양평 수양관',"
            + " start_date = DATE '2027-01-22', end_date = DATE '2027-01-24' WHERE id = ?",
        eventId);
    asker = participant("김하늘");
    participant("이은혜");
  }

  @AfterEach
  void realClock() {
    clock.reset();
  }

  /** The privacy policy tells of it 7 days before: off until then, on by itself after. */
  @Test
  void startsByItselfOnItsDay() throws Exception {
    UUID question = ask("수건 챙겨야 하나요?");
    clock.now = START.minusSeconds(1);
    assertThat(mayDraft(question)).isFalse();
    refused(question, owner, 404, "RESOURCE_NOT_FOUND");
    assertThat(model.requests).isEmpty();
    clock.now = START;
    assertThat(mayDraft(question)).isTrue();
    none(question);
    assertThat(model.requests).hasSize(1);
  }

  /** Only what every participant reads goes out, without the asker, names or contacts. */
  @Test
  void draftRestsOnWhatEveryParticipantReads(CapturedOutput output) throws Exception {
    notice("준비물 안내", "수건, 세면도구\\n문의 010-2222-3333", "ALL", true);
    notice("조장 모임", "조장만 아는 이야기", "LEADERS", true);
    notice("운영진 회의", "운영진만 아는 이야기", "STAFF", true);
    // A notice for picked people (DEC-178) stays out too.
    body(write(put(path("/fees/settings")), owner, "{\"amount\":80000,\"expectedVersion\":0}"));
    notice("회비 안내", "미납자만 아는 이야기", "UNPAID", true);
    notice("쓰는 중", "아직 안 올린 이야기", "ALL", false);
    item("18:00", "저녁 식사", "ALL", "식당");
    item("22:00", "운영진 정리", "STAFF", "본부");
    publishSchedule();
    item("23:00", "아직 공개 안 한 일정", "ALL", "강당");
    body(
        write(
            post(path("/faqs")),
            owner,
            "{\"question\":\"주차 되나요?\",\"answer\":\"본관 앞에 할 수 있어요.\"}"));
    UUID question = ask("은혜 언니랑 가는데 수건 챙겨야 하나요? 비밀질문 제 번호는 010-9999-8888이에요");
    model.answer =
        r ->
            new Reply(
                "네, 챙겨 오셔야 해요. 문의는 [연락처1]로 해 주세요.",
                List.of(id(r, "준비물"), "S99", id(r, "저녁 식사")),
                900,
                100);

    JsonNode result = json.readTree(body(write(post(draft(question)), owner, null)));

    assertThat(result.get("answer").asString())
        .isEqualTo("네, 챙겨 오셔야 해요. 문의는 010-2222-3333로 해 주세요.");
    assertThat(result.get("sources")).hasSize(2);
    assertThat(result.get("sources").get(0).get("type").asString()).isEqualTo("NOTICE");
    assertThat(result.get("sources").get(0).get("title").asString()).isEqualTo("준비물 안내");
    assertThat(result.get("sources").get(0).get("text").asString()).contains("010-2222-3333");
    assertThat(result.get("sources").get(1).get("title").asString())
        .isEqualTo("1일차 1월 22일 (금) 18:00 저녁 식사");

    Request sent = model.requests.getFirst();
    assertThat(sent.question()).isEqualTo("[이름] 언니랑 가는데 수건 챙겨야 하나요? 비밀질문 제 번호는 [번호]이에요");
    assertThat(sent.sources())
        .containsExactly(
            new Source("S1", "행사 정보", "날짜: 1월 22일 (금) ~ 1월 24일 (일)\n장소: 양평 수양관"),
            new Source("S2", "공지: 준비물 안내", "수건, 세면도구\n문의 [연락처1]"),
            new Source("S3", "일정: 1일차 1월 22일 (금) 18:00 저녁 식사", "장소: 식당"),
            new Source("S4", "자주 묻는 질문: 주차 되나요?", "본관 앞에 할 수 있어요."));
    assertThat(sent.toString()).doesNotContain("김하늘");
    // Nothing is saved, nobody is told, and the text is not logged.
    assertThat(count("SELECT count(*) FROM participant_questions WHERE answer IS NOT NULL"))
        .isZero();
    assertThat(count("SELECT count(*) FROM notifications WHERE kind = 'QUESTION_ANSWERED'"))
        .isZero();
    assertThat(output.getAll()).contains("answer draft ok").doesNotContain("비밀질문");
    assertThat(
            jdbc.queryForObject(
                "SELECT feature FROM ai_usage WHERE event_id = ?", String.class, eventId))
        .isEqualTo("ANSWER_DRAFT");
  }

  @Test
  void noAnswerWithoutSomethingToRestOn() throws Exception {
    UUID question = ask("강아지 데려가도 되나요?");
    model.answer = r -> new Reply("", List.of(), 1, 1);
    none(question);
    // Text that names no source it was given is not used.
    model.answer = r -> new Reply("될 것 같아요.", List.of("S42"), 1, 1);
    none(question);
  }

  /** An event with nothing published costs no call. */
  @Test
  void nothingToReadMeansNoCall() throws Exception {
    jdbc.update(
        "UPDATE events SET place = NULL, start_date = NULL, end_date = NULL WHERE id = ?", eventId);
    none(ask("수건 챙겨야 하나요?"));
    assertThat(model.requests).isEmpty();
    assertThat(count("SELECT count(*) FROM ai_daily_calls WHERE feature = 'ANSWER_DRAFT'"))
        .isZero();
  }

  @Test
  void healthQuestionIsNeitherOfferedNorSent() throws Exception {
    UUID health = ask("땅콩 알레르기가 있는데 간식은 어떻게 하나요?");
    UUID other = ask("수건 챙겨야 하나요?");
    assertThat(mayDraft(health)).isFalse();
    assertThat(mayDraft(other)).isTrue();
    refused(health, owner, 404, "RESOURCE_NOT_FOUND");
    assertThat(model.requests).isEmpty();
  }

  @Test
  void onlyWhoMayAnswerMayAsk() throws Exception {
    UUID question = ask("수건 챙겨야 하나요?");
    UUID staff = member("MEMBER");
    jdbc.update(
        "INSERT INTO event_users (space_id, event_id, user_id, role) VALUES (?, ?, ?, 'STAFF')",
        spaceId,
        eventId,
        staff);
    refused(question, login(staff), 403, "FORBIDDEN");
    refused(UUID.randomUUID(), owner, 404, "RESOURCE_NOT_FOUND");
    jdbc.update("UPDATE events SET lifecycle_status = 'ARCHIVED' WHERE id = ?", eventId);
    refused(question, owner, 409, "EVENT_ARCHIVED");
    assertThat(model.requests).isEmpty();
  }

  @Test
  void failuresAndTheDailyLimit() throws Exception {
    UUID question = ask("이은혜 어디 있어요?");
    model.answer =
        r -> {
          throw new IllegalStateException("down");
        };
    refused(question, owner, 502, "AI_FAILED");
    // A placeholder nobody can put back.
    model.answer = r -> new Reply("[이름] 님은 강당에 있어요.", List.of("S1"), 1, 1);
    refused(question, owner, 502, "AI_FAILED");
    refused(question, owner, 429, "AI_DAILY_LIMIT");
    assertThat(model.requests).hasSize(2);
  }

  // ---------------------------------------------------------------- helpers

  /** What the operator's list says of the button on {@code question}. */
  private boolean mayDraft(UUID question) throws Exception {
    JsonNode board =
        json.readTree(
            mvc.perform(get(path("/questions")).cookie(owner))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString());
    for (JsonNode row : board.get("questions")) {
      if (row.get("questionId").asString().equals(question.toString())) {
        return row.get("mayDraft").asBoolean();
      }
    }
    throw new AssertionError("no such question");
  }

  private void none(UUID question) throws Exception {
    JsonNode result = json.readTree(body(write(post(draft(question)), owner, null)));
    assertThat(result.get("answer").isNull()).isTrue();
    assertThat(result.get("sources")).isEmpty();
  }

  private void refused(UUID question, Cookie by, int httpStatus, String code) throws Exception {
    mvc.perform(write(post(draft(question)), by, null))
        .andExpect(status().is(httpStatus))
        .andExpect(jsonPath("$.code").value(code));
  }

  private static String id(Request request, String word) {
    return request.sources().stream()
        .filter(source -> source.label().contains(word))
        .findFirst()
        .orElseThrow()
        .id();
  }

  private String path(String suffix) {
    return "/api/v1/operator/events/" + eventId + suffix;
  }

  private String draft(UUID question) {
    return path("/questions/" + question + "/answer-draft");
  }

  private void notice(String title, String text, String audience, boolean publish)
      throws Exception {
    body(
        write(
            post(path("/notices")),
            owner,
            "{\"title\":\"%s\",\"body\":\"%s\",\"audience\":[{\"type\":\"%s\"}],\"publish\":%s}"
                .formatted(title, text, audience, publish)));
  }

  private void item(String start, String title, String audience, String place) throws Exception {
    body(
        write(
            post(path("/schedule/items")),
            owner,
            ("{\"day\":1,\"startTime\":\"%s\",\"title\":\"%s\",\"category\":\"PROGRAM\","
                    + "\"audience\":[{\"type\":\"%s\"}],\"place\":\"%s\"}")
                .formatted(start, title, audience, place)));
  }

  private void publishSchedule() throws Exception {
    long version =
        jdbc.queryForObject(
            "SELECT version FROM schedule_boards WHERE event_id = ?", Long.class, eventId);
    body(
        write(
            post(path("/schedule/publish")),
            owner,
            "{\"expectedBoardVersion\":" + version + ",\"notify\":false}"));
  }

  private UUID ask(String text) {
    UUID id = UUID.randomUUID();
    jdbc.update(
        "INSERT INTO participant_questions (id, space_id, event_id, participant_id, body,"
            + " created_at) VALUES (?, ?, ?, ?, ?, now())",
        id,
        spaceId,
        eventId,
        asker,
        text);
    return id;
  }

  private UUID participant(String name) {
    UUID id = UUID.randomUUID();
    jdbc.update(
        """
        INSERT INTO participants (
          id, space_id, event_id, name, phone, phone_hash, phone_last4, created_at, updated_at)
        VALUES (?, ?, ?, ?, '010-1111-2222', ?, '2222', now(), now())
        """,
        id,
        spaceId,
        eventId,
        name,
        "h".repeat(64));
    return id;
  }

  private UUID member(String role) {
    UUID id = UUID.randomUUID();
    jdbc.update("INSERT INTO users (id, display_name) VALUES (?, '운영자')", id);
    jdbc.update(
        "INSERT INTO members (space_id, user_id, role) VALUES (?, ?, ?)", spaceId, id, role);
    return id;
  }

  private int count(String sql) {
    // The database is shared with other tests; every table counted here has event_id.
    String own = sql + (sql.contains(" WHERE ") ? " AND " : " WHERE ");
    if (sql.contains("ai_daily_calls")) {
      return jdbc.queryForObject(own + "scope_id = ?", Integer.class, eventId);
    }
    return jdbc.queryForObject(own + "event_id = ?", Integer.class, eventId);
  }

  private Cookie login(UUID userId) throws Exception {
    return mvc.perform(
            write(post("/api/v1/operator/auth/login"), null, "{\"userId\":\"" + userId + "\"}"))
        .andExpect(status().isOk())
        .andReturn()
        .getResponse()
        .getCookie("SCENE_SESSION");
  }

  private String body(MockHttpServletRequestBuilder request) throws Exception {
    ResultActions result = mvc.perform(request).andExpect(status().is2xxSuccessful());
    return result.andReturn().getResponse().getContentAsString();
  }

  private static MockHttpServletRequestBuilder write(
      MockHttpServletRequestBuilder request, Cookie session, String body) {
    Cookie csrf = new Cookie("XSRF-TOKEN", CSRF);
    if (session == null) {
      request.cookie(csrf);
    } else {
      request.cookie(session, csrf);
    }
    request.header("X-XSRF-TOKEN", CSRF);
    return body == null ? request : request.contentType(MediaType.APPLICATION_JSON).content(body);
  }

  static class FakeModel implements AnswerDraftModel {
    final List<Request> requests = new ArrayList<>();
    Function<Request, Reply> answer;

    @Override
    public Reply draft(Request request) throws Failure {
      requests.add(request);
      try {
        return answer.apply(request);
      } catch (RuntimeException e) {
        throw new Failure("fake", e);
      }
    }

    void reset() {
      requests.clear();
      answer = r -> new Reply("", List.of(), 0, 0);
    }
  }

  @TestConfiguration(proxyBeanMethods = false)
  static class Fake {
    @Bean
    @Primary
    FakeModel fakeAnswerDraftModel() {
      return new FakeModel();
    }
  }
}
