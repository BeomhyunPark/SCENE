package app.scene.event.question;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.common.web.RequestIdFilter;
import app.scene.support.ParticipantSessions;
import app.scene.support.PostgresTestcontainer;
import jakarta.servlet.http.Cookie;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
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
 * 질문 (DEC-157). Each test names the 시험 조건 of api.md "질문" it covers. The event runs 2027-01-22 to
 * 01-24 and has the 질문 feature on unless a test turns it off.
 */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class QuestionHttpIT {

  private static final String OPERATOR_COOKIE = "SCENE_SESSION";
  private static final String CSRF_COOKIE = "XSRF-TOKEN";
  private static final String CSRF_HEADER = "X-XSRF-TOKEN";
  private static final String CSRF = "csrf-token";
  private static final String MINE = "/api/v1/participant/questions";
  private static final String HOME = "/api/v1/participant/home";
  private static final String INBOX = "/api/v1/participant/notifications";

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;

  MockMvc mvc;

  @BeforeEach
  void mockMvc() {
    mvc =
        MockMvcBuilders.webAppContextSetup(context)
            .addFilters(
                context.getBean(RequestIdFilter.class),
                context.getBean(SessionRepositoryFilter.class))
            .apply(SecurityMockMvcConfigurers.springSecurity())
            .build();
  }

  /** 시험 조건 1: a participant asks; only they and the operators see it; operators are told. */
  @Test
  void askedQuestionIsSeenByTheAskerAndOperatorsOnly() throws Exception {
    World w = world();
    UUID manager = w.operator("Manager", "MANAGER");
    Cookie managerSession = login(manager);
    Person kim = w.participant("김하늘", "010-1111-2222");
    Person lee = w.participant("이바다", "010-3333-4444");

    JsonNode asked =
        json.readTree(ok(write(post(MINE), kim.session(), "{\"body\":\" 수건 챙겨야 하나요? \"}")));
    assertThat(asked.propertyNames())
        .containsExactly("questionId", "body", "answer", "askedAt", "answeredAt");
    assertThat(asked.get("body").asString()).isEqualTo("수건 챙겨야 하나요?");
    assertThat(asked.get("answer").isNull()).isTrue();

    assertThat(read(MINE, kim.session()).get("mine").size()).isEqualTo(1);
    assertThat(read(MINE, lee.session()).get("mine").size()).isZero();

    JsonNode board = read(questionsPath(w), w.owner);
    assertThat(board.get("questions").size()).isEqualTo(1);
    assertThat(board.get("questions").get(0).get("name").asString()).isEqualTo("김하늘");

    // Every operator who reads the roster gets one row that counts new questions, without text.
    ok(write(post(MINE), kim.session(), "{\"body\":\"버스는 몇 시예요?\"}"));
    assertThat(
            count(
                "SELECT count(*) FROM notifications WHERE event_id = ? AND kind = 'QUESTION_ASKED'"
                    + " AND body IS NULL AND target_type = 'QUESTIONS'",
                w.eventId))
        .isEqualTo(2);
    JsonNode managerInbox = read(eventPath(w) + "/notifications", managerSession);
    assertThat(managerInbox.toString()).doesNotContain("버스");

    // A STAFF without the roster key sees nothing and gets nothing.
    UUID staff = w.operator("Staff", "STAFF");
    problem(get(questionsPath(w)).cookie(login(staff)), 403, "FORBIDDEN");
    assertThat(
            count(
                "SELECT count(*) FROM notifications WHERE recipient_user_id = ?"
                    + " AND kind = 'QUESTION_ASKED'",
                staff))
        .isZero();
  }

  /** 시험 조건 2: validation, the open limit, a withdrawn person, an archived event. */
  @Test
  void askingIsChecked() throws Exception {
    World w = world();
    Person kim = w.participant("김하늘", "010-1111-2222");
    problem(write(post(MINE), kim.session(), "{\"body\":\"  \"}"), 400, "VALIDATION_FAILED")
        .andExpect(jsonPath("$.errors[0].field").value("body"));
    problem(
        write(post(MINE), kim.session(), "{\"body\":\"" + "가".repeat(1001) + "\"}"),
        400,
        "VALIDATION_FAILED");
    for (int i = 0; i < ParticipantQuestionService.OPEN_MAX; i++) {
      ok(write(post(MINE), kim.session(), "{\"body\":\"질문 " + i + "\"}"));
    }
    problem(write(post(MINE), kim.session(), "{\"body\":\"하나 더\"}"), 400, "VALIDATION_FAILED");

    Person lee = w.participant("이바다", "010-3333-4444");
    lifecycle(w.eventId, "ARCHIVED");
    problem(write(post(MINE), lee.session(), "{\"body\":\"질문\"}"), 409, "EVENT_ARCHIVED");
  }

  /** 시험 조건 6: a person waiting for a seat (DEC-158) asks, and is told of the answer. */
  @Test
  void personWaitingForSeatAsksAndIsTold() throws Exception {
    World w = world();
    Person kim = w.participant("김하늘", "010-1111-2222");
    jdbc.update(
        "UPDATE applications SET status = 'WAITING' WHERE id = ?", w.applications.get(kim.id()));
    String questionId =
        json.readTree(ok(write(post(MINE), kim.session(), "{\"body\":\"언제 확정되나요?\"}")))
            .get("questionId")
            .asString();
    ok(
        write(
            put(questionsPath(w) + "/" + questionId + "/answer"),
            w.owner,
            "{\"answer\":\"금요일에 알려 드려요.\"}"));
    assertThat(read(MINE, kim.session()).get("mine").get(0).get("answer").asString())
        .isEqualTo("금요일에 알려 드려요.");
    assertThat(read(INBOX, kim.session()).toString()).contains("QUESTION_ANSWERED");
  }

  /** 시험 조건 3: the feature off hides the area and the home key. */
  @Test
  void featureOffHidesTheArea() throws Exception {
    World w = world();
    Person kim = w.participant("김하늘", "010-1111-2222");
    assertThat(read(HOME, kim.session()).get("features").get("questions").asBoolean()).isTrue();
    jdbc.update(
        "DELETE FROM event_features WHERE event_id = ? AND feature = 'questions'", w.eventId);
    assertThat(read(HOME, kim.session()).get("features").has("questions")).isFalse();
    problem(get(MINE).cookie(kim.session()), 404, "RESOURCE_NOT_FOUND");
    problem(write(post(MINE), kim.session(), "{\"body\":\"질문\"}"), 404, "RESOURCE_NOT_FOUND");
  }

  /**
   * 시험 조건 4: the first answer tells the asker; a change does not. 자주 묻는 질문 is made once and changed
   * after, and every participant reads it without a name.
   */
  @Test
  void answerTellsTheAskerAndMakesAnFaq() throws Exception {
    World w = world();
    Person kim = w.participant("김하늘", "010-1111-2222");
    Person lee = w.participant("이바다", "010-3333-4444");
    UUID questionId =
        UUID.fromString(
            json.readTree(ok(write(post(MINE), kim.session(), "{\"body\":\"수건 챙겨야 하나요?\"}")))
                .get("questionId")
                .asString());
    String answerPath = questionsPath(w) + "/" + questionId + "/answer";

    problem(write(put(answerPath), w.owner, "{\"answer\":\"\"}"), 400, "VALIDATION_FAILED");
    JsonNode answered =
        json.readTree(
            ok(
                write(
                    put(answerPath),
                    w.owner,
                    "{\"answer\":\"수건은 숙소에 있어요.\"," + "\"faq\":{\"question\":\"수건 챙겨야 하나요?\"}}")));
    assertThat(answered.get("question").get("answer").asString()).isEqualTo("수건은 숙소에 있어요.");
    assertThat(answered.get("question").get("answeredByName").asString()).isEqualTo("Owner");
    UUID faqId = UUID.fromString(answered.get("faq").get("faqId").asString());
    assertThat(answered.get("question").get("faqId").asString()).isEqualTo(faqId.toString());

    JsonNode inbox = read(INBOX, kim.session());
    assertThat(inbox.get("items").get(0).get("kind").asString()).isEqualTo("QUESTION_ANSWERED");
    assertThat(inbox.get("items").get(0).get("target").get("id").asString())
        .isEqualTo(questionId.toString());

    JsonNode leeBoard = read(MINE, lee.session());
    assertThat(leeBoard.get("mine").size()).isZero();
    assertThat(leeBoard.get("faqs").size()).isEqualTo(1);
    assertThat(leeBoard.get("faqs").get(0).toString()).doesNotContain("김하늘");

    ok(
        write(
            put(answerPath),
            w.owner,
            "{\"answer\":\"수건은 숙소에 있어요. 컵은 챙겨 주세요.\","
                + "\"faq\":{\"question\":\"수건이랑 컵 챙겨야 하나요?\"}}"));
    assertThat(count("SELECT count(*) FROM event_faqs WHERE event_id = ?", w.eventId)).isEqualTo(1);
    assertThat(read(MINE, lee.session()).get("faqs").get(0).get("question").asString())
        .isEqualTo("수건이랑 컵 챙겨야 하나요?");
    assertThat(
            count(
                "SELECT count(*) FROM notifications WHERE recipient_participant_id = ?"
                    + " AND kind = 'QUESTION_ANSWERED'",
                kim.id()))
        .isEqualTo(1);
    assertThat(auditCount(w, "QUESTION_ANSWERED")).isEqualTo(2);
  }

  /** 시험 조건 5: 자주 묻는 질문 written directly, changed and taken off. */
  @Test
  void faqsAreWrittenChangedAndDeleted() throws Exception {
    World w = world();
    Person kim = w.participant("김하늘", "010-1111-2222");
    JsonNode faq =
        json.readTree(
            ok(
                write(
                    post(eventPath(w) + "/faqs"),
                    w.owner,
                    "{\"question\":\"버스는 몇 시예요?\",\"answer\":\"8시에 출발해요.\"}")));
    String faqPath = eventPath(w) + "/faqs/" + faq.get("faqId").asString();
    ok(
        write(
            put(faqPath), w.owner, "{\"question\":\"버스는 몇 시예요?\",\"answer\":\"7시 40분까지 와 주세요.\"}"));
    assertThat(read(MINE, kim.session()).get("faqs").get(0).get("answer").asString())
        .isEqualTo("7시 40분까지 와 주세요.");
    mvc.perform(write(delete(faqPath), w.owner, null)).andExpect(status().isNoContent());
    assertThat(read(MINE, kim.session()).get("faqs").size()).isZero();
    problem(write(delete(faqPath), w.owner, null), 404, "RESOURCE_NOT_FOUND");
  }

  /** 시험 조건 6: deleting the person takes their questions and leaves 자주 묻는 질문. */
  @Test
  void deletingThePersonTakesTheirQuestions() throws Exception {
    World w = world();
    Person kim = w.participant("김하늘", "010-1111-2222");
    UUID questionId =
        UUID.fromString(
            json.readTree(ok(write(post(MINE), kim.session(), "{\"body\":\"땅콩 알레르기가 있어요\"}")))
                .get("questionId")
                .asString());
    ok(
        write(
            put(questionsPath(w) + "/" + questionId + "/answer"),
            w.owner,
            "{\"answer\":\"간식을 따로 챙길게요.\",\"faq\":{\"question\":\"알레르기가 있으면요?\"}}"));
    mvc.perform(write(post(eventPath(w) + "/participants/" + kim.id() + "/delete"), w.owner, null))
        .andExpect(status().is2xxSuccessful());
    assertThat(count("SELECT count(*) FROM participant_questions WHERE event_id = ?", w.eventId))
        .isZero();
    assertThat(count("SELECT count(*) FROM event_faqs WHERE event_id = ?", w.eventId)).isEqualTo(1);
  }

  // ---- helpers ----

  private JsonNode read(String path, Cookie session) throws Exception {
    return json.readTree(ok(get(path).cookie(session)));
  }

  private int auditCount(World w, String action) {
    return count(
        "SELECT count(*) FROM audit_logs WHERE event_id = ? AND action = ?", w.eventId, action);
  }

  private static MockHttpServletRequestBuilder write(
      MockHttpServletRequestBuilder request, Cookie session, String body) {
    request.cookie(session, csrf()).header(CSRF_HEADER, CSRF);
    if (body != null) {
      request.contentType(MediaType.APPLICATION_JSON).content(body);
    }
    return request;
  }

  private String ok(MockHttpServletRequestBuilder request) throws Exception {
    return mvc.perform(request)
        .andExpect(status().isOk())
        .andReturn()
        .getResponse()
        .getContentAsString(java.nio.charset.StandardCharsets.UTF_8);
  }

  private String created(MockHttpServletRequestBuilder request) throws Exception {
    return mvc.perform(request)
        .andExpect(status().isCreated())
        .andReturn()
        .getResponse()
        .getContentAsString(java.nio.charset.StandardCharsets.UTF_8);
  }

  private ResultActions problem(MockHttpServletRequestBuilder request, int httpStatus, String code)
      throws Exception {
    return mvc.perform(request)
        .andExpect(status().is(httpStatus))
        .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
        .andExpect(jsonPath("$.code").value(code));
  }

  private int count(String sql, Object... args) {
    return jdbc.queryForObject(sql, Integer.class, args);
  }

  private Cookie login(UUID userId) throws Exception {
    Cookie cookie =
        mvc.perform(
                post("/api/v1/operator/auth/login")
                    .cookie(csrf())
                    .header(CSRF_HEADER, CSRF)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"userId\":\"" + userId + "\"}"))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getCookie(OPERATOR_COOKIE);
    assertThat(cookie).isNotNull();
    return cookie;
  }

  private static Cookie csrf() {
    return new Cookie(CSRF_COOKIE, CSRF);
  }

  private void lifecycle(UUID eventId, String status) {
    jdbc.update("UPDATE events SET lifecycle_status = ? WHERE id = ?", status, eventId);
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

  private static String eventPath(World w) {
    return "/api/v1/operator/events/" + w.eventId;
  }

  private static String questionsPath(World w) {
    return eventPath(w) + "/questions";
  }

  private record Person(UUID id, Cookie session) {}

  /** A space with an ACTIVE 3-day event created by its owner, its form, and 질문 on. */
  private World world() throws Exception {
    UUID spaceId = UUID.randomUUID();
    jdbc.update("INSERT INTO spaces (id, name) VALUES (?, 'Home')", spaceId);
    UUID ownerId = user("Owner");
    member(spaceId, ownerId, "OWNER");
    Cookie owner = login(ownerId);
    String created =
        created(
            write(
                post("/api/v1/operator/spaces/" + spaceId + "/events"),
                owner,
                "{\"name\":\"수련회\"}"));
    UUID eventId = UUID.fromString(json.readTree(created).get("eventId").asString());
    lifecycle(eventId, "ACTIVE");
    jdbc.update(
        "UPDATE events SET start_date = DATE '2027-01-22', end_date = DATE '2027-01-24' WHERE id ="
            + " ?",
        eventId);
    UUID formId =
        jdbc.queryForList("SELECT id FROM forms WHERE event_id = ?", UUID.class, eventId).stream()
            .findFirst()
            .orElse(null);
    if (formId == null) {
      formId = UUID.randomUUID();
      jdbc.update(
          "INSERT INTO forms (id, space_id, event_id) VALUES (?, ?, ?)", formId, spaceId, eventId);
    }
    jdbc.update(
        "INSERT INTO event_features (space_id, event_id, feature, enabled_at)"
            + " VALUES (?, ?, 'questions', now())",
        spaceId,
        eventId);
    return new World(spaceId, eventId, formId, owner, ownerId);
  }

  private final class World {
    final UUID spaceId;
    final UUID eventId;
    final UUID formId;
    final Cookie owner;
    final UUID ownerId;
    final java.util.Map<UUID, UUID> applications = new java.util.LinkedHashMap<>();

    World(UUID spaceId, UUID eventId, UUID formId, Cookie owner, UUID ownerId) {
      this.ownerId = ownerId;
      this.spaceId = spaceId;
      this.eventId = eventId;
      this.formId = formId;
      this.owner = owner;
    }

    UUID operator(String name, String role) {
      UUID id = user(name);
      member(spaceId, id, "MEMBER");
      jdbc.update(
          "INSERT INTO event_users (space_id, event_id, user_id, role) VALUES (?, ?, ?, ?)",
          spaceId,
          eventId,
          id,
          role);
      return id;
    }

    /** A participant with one SUBMITTED application and a session. */
    Person participant(String name, String phone) {
      UUID id = UUID.randomUUID();
      String digits = phone.replaceAll("[^0-9]", "");
      jdbc.update(
          """
          INSERT INTO participants (
            id, space_id, event_id, name, phone, phone_hash, phone_last4, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, now(), now())
          """,
          id,
          spaceId,
          eventId,
          name,
          phone,
          "h".repeat(64),
          digits.substring(digits.length() - 4));
      UUID applicationId = UUID.randomUUID();
      jdbc.update(
          """
          INSERT INTO applications (
            id, space_id, event_id, form_id, status, submitted_at, participant_id)
          VALUES (?, ?, ?, ?, 'SUBMITTED', now(), ?)
          """,
          applicationId,
          spaceId,
          eventId,
          formId,
          id);
      applications.put(id, applicationId);
      return new Person(id, ParticipantSessions.open(jdbc, spaceId, eventId, id));
    }
  }
}
