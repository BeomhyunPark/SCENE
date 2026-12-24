package app.scene.event.survey;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.common.web.RequestIdFilter;
import app.scene.support.ParticipantSessions;
import app.scene.support.PostgresTestcontainer;
import app.scene.support.ProtectedSheets;
import jakarta.servlet.http.Cookie;
import java.util.ArrayList;
import java.util.List;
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
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

/**
 * Post-event survey: operator questions, open and close, participant answers, results (DEC-116).
 */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class SurveyHttpIT {

  private static final String OPERATOR_COOKIE = "SCENE_SESSION";
  private static final String CSRF_COOKIE = "XSRF-TOKEN";
  private static final String CSRF_HEADER = "X-XSRF-TOKEN";
  private static final String CSRF = "csrf-token";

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

  @Test
  void endedEventOpensOnceAnswersStayAnonymousAndCloseStopsAnswers() throws Exception {
    Held e = openEvent();
    Cookie kim = e.participant("김참가", "010-1111-0001");
    Cookie lee = e.participant("이참가", "010-1111-0002");

    JsonNode unsaved = read(e);
    assertThat(unsaved.get("version").asInt()).isZero();
    assertThat(unsaved.get("status").asString()).isEqualTo("DRAFT");
    assertThat(unsaved.get("questions")).hasSize(4);
    assertThat(unsaved.get("participantCount").asInt()).isEqualTo(2);
    assertThat(read(e).get("questions").get(0).get("fieldId"))
        .isEqualTo(unsaved.get("questions").get(0).get("fieldId"));

    // Not ended yet: no opening, and participants see nothing.
    problem(op(post(path(e, "/open")), e.owner), 409, "INVALID_STATE_TRANSITION");
    problem(mvc.perform(get("/api/v1/participant/survey").cookie(kim)), 404, "RESOURCE_NOT_FOUND");

    lifecycle(e.eventId, "ENDED");
    long homeBefore = homeVersion(e);
    JsonNode opened = ok(op(post(path(e, "/open")), e.owner));
    assertThat(opened.get("status").asString()).isEqualTo("OPEN");
    assertThat(opened.get("open").asBoolean()).isTrue();
    assertThat(surveyNotifications(e.eventId)).isEqualTo(2);
    assertThat(homeVersion(e)).isGreaterThan(homeBefore);

    JsonNode mine = ok(mvc.perform(get("/api/v1/participant/survey").cookie(kim)));
    assertThat(mine.get("open").asBoolean()).isTrue();
    assertThat(mine.get("response").isNull()).isTrue();
    JsonNode questions = mine.get("questions");
    String overall = questions.get(0).get("fieldId").asString();
    String best = questions.get(1).get("fieldId").asString();
    String again = questions.get(3).get("fieldId").asString();

    // A required question missing is refused.
    problem(respond(kim, answers(best, text("찬양"))), 400, "APPLICATION_VALIDATION_FAILED");

    JsonNode saved =
        ok(
            respond(
                kim,
                answers(overall, option("opt_score5"), best, text("저녁 찬양"), again, yesNo(true))));
    assertThat(saved.get("response").get("answers")).hasSize(3);
    // Changing the answer keeps one response.
    ok(respond(kim, answers(overall, option("opt_score4"), again, yesNo(true))));
    ok(
        respond(
            lee, answers(overall, option("opt_score4"), best, text("조 모임"), again, yesNo(false))));
    assertThat(responseCount(e.eventId)).isEqualTo(2);

    JsonNode results = ok(mvc.perform(get(path(e, "/results")).cookie(e.owner)));
    assertThat(results.get("responseCount").asInt()).isEqualTo(2);
    JsonNode scale = results.get("questions").get(0);
    assertThat(scale.get("answered").asInt()).isEqualTo(2);
    assertThat(scale.get("options").get(3).get("count").asInt()).isEqualTo(2);
    assertThat(scale.get("options").get(4).get("count").asInt()).isZero();
    assertThat(results.get("questions").get(1).get("texts")).hasSize(1);
    assertThat(results.get("questions").get(1).get("texts").get(0).asString()).isEqualTo("조 모임");
    JsonNode yes = results.get("questions").get(3);
    assertThat(yes.get("yes").asInt()).isEqualTo(1);
    assertThat(yes.get("no").asInt()).isEqualTo(1);
    assertThat(results.toString()).doesNotContain("김참가").doesNotContain("이참가");

    String csv =
        ProtectedSheets.csv(
            op(ProtectedSheets.withPassword(post(path(e, "/export"))), e.owner)
                .andExpect(status().isOk())
                .andExpect(
                    content()
                        .contentTypeCompatibleWith(
                            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
                .andReturn()
                .getResponse()
                .getContentAsByteArray());
    assertThat(csv).contains("전체 만족도").contains("조 모임").contains("아니요");
    assertThat(csv).doesNotContain("김참가").doesNotContain("010");
    assertThat(csv.split("\r\n")).hasSize(3);

    JsonNode closed = ok(op(post(path(e, "/close")), e.owner));
    assertThat(closed.get("status").asString()).isEqualTo("CLOSED");
    problem(
        respond(kim, answers(overall, option("opt_score1"), again, yesNo(true))),
        409,
        "SURVEY_CLOSED");
    JsonNode afterClose = ok(mvc.perform(get("/api/v1/participant/survey").cookie(kim)));
    assertThat(afterClose.get("open").asBoolean()).isFalse();
    assertThat(afterClose.get("response").isNull()).isFalse();

    // Opening again sends no second notification.
    ok(op(post(path(e, "/open")), e.owner));
    assertThat(surveyNotifications(e.eventId)).isEqualTo(2);

    // A reopened (ACTIVE) event hides the survey from participants.
    lifecycle(e.eventId, "ACTIVE");
    problem(mvc.perform(get("/api/v1/participant/survey").cookie(kim)), 404, "RESOURCE_NOT_FOUND");
  }

  @Test
  void surveyIsNotOpenedAfterParticipantSessionsAreGone() throws Exception {
    Held e = openEvent();
    e.participant("김참가", "010-1111-0001");
    lifecycle(e.eventId, "ENDED");
    // Sessions last until end date + 1 + 7 days; 20 days after the end nobody can answer or sign
    // in.
    jdbc.update(
        "UPDATE events SET end_date = current_date - 20, start_date = current_date - 22"
            + " WHERE id = ?",
        e.eventId);

    problem(op(post(path(e, "/open")), e.owner), 409, "EVENT_ENDED");

    assertThat(surveyNotifications(e.eventId)).isZero();
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM event_surveys WHERE event_id = ? AND status = 'OPEN'",
                Integer.class,
                e.eventId))
        .isZero();

    // Still inside the window: opens as before.
    jdbc.update("UPDATE events SET end_date = current_date - 2 WHERE id = ?", e.eventId);
    ok(op(post(path(e, "/open")), e.owner));
    assertThat(surveyNotifications(e.eventId)).isEqualTo(1);
  }

  @Test
  void questionsSaveWithVersionAndLockOnceAnswered() throws Exception {
    Held e = openEvent();
    Cookie kim = e.participant("김참가", "010-2222-0001");
    JsonNode unsaved = read(e);
    ArrayNode questions = (ArrayNode) unsaved.get("questions").deepCopy();
    ObjectNode added = questions.addObject();
    added.put("label", "다음 장소 추천");
    added.put("answerType", "SHORT_TEXT");
    added.put("required", false);

    JsonNode saved = ok(save(e, questions, 0));
    assertThat(saved.get("version").asInt()).isEqualTo(1);
    assertThat(saved.get("questions")).hasSize(5);
    problem(save(e, questions, 0), 409, "CONCURRENT_MODIFICATION");

    ArrayNode unknown = (ArrayNode) saved.get("questions").deepCopy();
    ((ObjectNode) unknown.get(0)).put("fieldId", UUID.randomUUID().toString());
    problem(save(e, unknown, 1), 400, "VALIDATION_FAILED");

    lifecycle(e.eventId, "ENDED");
    ok(op(post(path(e, "/open")), e.owner));
    JsonNode current = read(e);
    String overall = current.get("questions").get(0).get("fieldId").asString();
    String again = current.get("questions").get(3).get("fieldId").asString();
    ok(respond(kim, answers(overall, option("opt_score3"), again, yesNo(true))));
    current = read(e);
    assertThat(current.get("locked").asBoolean()).isTrue();
    int version = current.get("version").asInt();

    ArrayNode retyped = (ArrayNode) current.get("questions").deepCopy();
    ((ObjectNode) retyped.get(1)).put("answerType", "SHORT_TEXT");
    ((ObjectNode) retyped.get(1)).set("config", json.createObjectNode());
    problem(save(e, retyped, version), 409, "FIELD_LOCKED");
    ArrayNode removed = (ArrayNode) current.get("questions").deepCopy();
    removed.remove(4);
    problem(save(e, removed, version), 409, "FIELD_LOCKED");
    ArrayNode reworded = (ArrayNode) current.get("questions").deepCopy();
    ((ObjectNode) reworded.get(1)).put("label", "가장 좋았던 프로그램");
    JsonNode wording = ok(save(e, reworded, version));
    assertThat(wording.get("questions").get(1).get("label").asString()).isEqualTo("가장 좋았던 프로그램");
  }

  @Test
  void staffReadsButCannotChangeAndOthersAreKeptOut() throws Exception {
    Held e = openEvent();
    lifecycle(e.eventId, "ENDED");
    UUID staffId = user("Staff");
    member(e.spaceId, staffId, "MEMBER");
    jdbc.update(
        "INSERT INTO event_users (space_id, event_id, user_id, role) VALUES (?, ?, ?, 'STAFF')",
        e.spaceId,
        e.eventId,
        staffId);
    Cookie staff = login(staffId);
    ok(mvc.perform(get(path(e, "")).cookie(staff)));
    ok(mvc.perform(get(path(e, "/results")).cookie(staff)));
    problem(op(post(path(e, "/open")), staff), 403, "FORBIDDEN");

    UUID memberId = user("Member");
    member(e.spaceId, memberId, "MEMBER");
    problem(mvc.perform(get(path(e, "")).cookie(login(memberId))), 403, "FORBIDDEN");

    lifecycle(e.eventId, "ARCHIVED");
    problem(op(post(path(e, "/open")), e.owner), 409, "EVENT_ARCHIVED");
  }

  private JsonNode read(Held e) throws Exception {
    return ok(mvc.perform(get(path(e, "")).cookie(e.owner)));
  }

  private ResultActions respond(Cookie participant, String body) throws Exception {
    return mvc.perform(
        put("/api/v1/participant/survey/response")
            .cookie(participant, csrf())
            .header(CSRF_HEADER, CSRF)
            .contentType(MediaType.APPLICATION_JSON)
            .content(body));
  }

  private ResultActions op(MockHttpServletRequestBuilder request, Cookie session) throws Exception {
    return mvc.perform(
        request
            .cookie(session, csrf())
            .header(CSRF_HEADER, CSRF)
            .contentType(MediaType.APPLICATION_JSON));
  }

  private ResultActions save(Held e, ArrayNode questions, int version) throws Exception {
    return mvc.perform(
        put(path(e, "/questions"))
            .cookie(e.owner, csrf())
            .header(CSRF_HEADER, CSRF)
            .contentType(MediaType.APPLICATION_JSON)
            .content(body(questions, version)));
  }

  private String body(ArrayNode questions, int version) {
    ObjectNode out = json.createObjectNode();
    out.set("questions", questions);
    out.put("expectedVersion", version);
    return json.writeValueAsString(out);
  }

  private String answers(Object... pairs) {
    List<String> items = new ArrayList<>();
    for (int i = 0; i < pairs.length; i += 2) {
      items.add("{\"fieldId\":\"" + pairs[i] + "\",\"value\":" + pairs[i + 1] + "}");
    }
    return "{\"answers\":[" + String.join(",", items) + "]}";
  }

  private static String option(String id) {
    return "{\"optionId\":\"" + id + "\"}";
  }

  private static String text(String text) {
    return "{\"text\":\"" + text + "\"}";
  }

  private static String yesNo(boolean value) {
    return "{\"value\":" + value + "}";
  }

  private JsonNode ok(ResultActions result) throws Exception {
    return json.readTree(
        result.andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
  }

  private void problem(ResultActions result, int httpStatus, String code) throws Exception {
    result.andExpect(status().is(httpStatus)).andExpect(jsonPath("$.code").value(code));
  }

  private static String path(Held e, String rest) {
    return "/api/v1/operator/events/" + e.eventId + "/survey" + rest;
  }

  private int surveyNotifications(UUID eventId) {
    return jdbc.queryForObject(
        "SELECT count(*) FROM notifications WHERE event_id = ? AND kind = 'SURVEY_OPENED'",
        Integer.class,
        eventId);
  }

  private int responseCount(UUID eventId) {
    return jdbc.queryForObject(
        "SELECT count(*) FROM event_survey_responses WHERE event_id = ?", Integer.class, eventId);
  }

  private long homeVersion(Held e) {
    List<Long> found =
        jdbc.queryForList(
            "SELECT home FROM participant_feed_versions WHERE event_id = ?", Long.class, e.eventId);
    return found.isEmpty() ? 0 : found.get(0);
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

  private Held openEvent() throws Exception {
    UUID spaceId = UUID.randomUUID();
    jdbc.update("INSERT INTO spaces (id, name) VALUES (?, 'Home')", spaceId);
    UUID ownerId = user("Owner");
    member(spaceId, ownerId, "OWNER");
    Cookie owner = login(ownerId);
    String created =
        mvc.perform(
                post("/api/v1/operator/spaces/" + spaceId + "/events")
                    .cookie(owner, csrf())
                    .header(CSRF_HEADER, CSRF)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"name\":\"행사\"}"))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    UUID eventId = UUID.fromString(json.readTree(created).get("eventId").asString());
    UUID formId = UUID.randomUUID();
    jdbc.update(
        "INSERT INTO forms (id, space_id, event_id) VALUES (?, ?, ?)", formId, spaceId, eventId);
    return new Held(spaceId, eventId, formId, owner);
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

  private final class Held {
    final UUID spaceId;
    final UUID eventId;
    final UUID formId;
    final Cookie owner;

    Held(UUID spaceId, UUID eventId, UUID formId, Cookie owner) {
      this.spaceId = spaceId;
      this.eventId = eventId;
      this.formId = formId;
      this.owner = owner;
    }

    Cookie participant(String name, String phone) {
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
      jdbc.update(
          """
          INSERT INTO applications (
            id, space_id, event_id, form_id, status, submitted_at, participant_id)
          VALUES (?, ?, ?, ?, 'SUBMITTED', now(), ?)
          """,
          UUID.randomUUID(),
          spaceId,
          eventId,
          formId,
          id);
      return ParticipantSessions.open(jdbc, spaceId, eventId, id);
    }
  }
}
