package app.scene.event.form;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.common.web.RequestIdFilter;
import app.scene.support.PostgresTestcontainer;
import jakarta.servlet.http.Cookie;
import java.time.LocalDate;
import java.time.ZoneId;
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
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * The event closes registration (DEC-109, #803). Ending turns both form switches off and REOPEN
 * leaves them off. An ACTIVE event past its end date (midnight in Seoul after the last day) takes
 * no applications, no resubmits and no edits.
 */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class EventEndRegistrationHttpIT {

  private static final String OPERATOR_COOKIE = "SCENE_SESSION";
  private static final String CSRF_COOKIE = "XSRF-TOKEN";
  private static final String CSRF_HEADER = "X-XSRF-TOKEN";
  private static final String CSRF = "csrf-token";
  private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");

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
  void endTurnsBothSwitchesOffAndReopenLeavesThemOff() throws Exception {
    Held event = openEvent("End owner");
    Opened form = createForm(event);
    activate(event);
    ok(patchForm(form, event, "{\"acceptingApplications\":true}", "req-open"));
    applied(form, "김하늘", "010-1234-5678");
    Cookie participant = signIn(form, "김하늘", "010-1234-5678");

    ok(lifecycle(event, "end", "{\"expectedLifecycleVersion\":1}"));

    // Both switches are off in the same transaction, and the end is audited with it.
    assertThat(stored(form, "accepting_applications")).isEqualTo(false);
    assertThat(stored(form, "accepting_edits")).isEqualTo(false);
    JsonNode detail =
        json.readTree(
            jdbc.queryForObject(
                "SELECT detail::text FROM audit_logs WHERE event_id = ? AND action = 'EVENT_END'",
                String.class,
                event.eventId));
    assertThat(detail.get("registrationClosed").booleanValue()).isTrue();
    assertThat(registration(form, event)).isEqualTo("CLOSED");
    problem(publicForm(form, "req-ended"), 409, "EVENT_ENDED");

    // An ended event reads as closed even if a switch were still stored on.
    jdbc.update("UPDATE forms SET accepting_applications = true WHERE id = ?", form.formId);
    assertThat(registration(form, event)).isEqualTo("CLOSED");
    assertThat(listedRegistration(form, event)).isEqualTo("CLOSED");
    jdbc.update("UPDATE forms SET accepting_applications = false WHERE id = ?", form.formId);

    ok(lifecycle(event, "reopen", "{\"expectedLifecycleVersion\":2,\"reason\":\"정산 정리\"}"));

    // REOPEN does not quietly open applications or edits again.
    assertThat(stored(form, "accepting_applications")).isEqualTo(false);
    assertThat(stored(form, "accepting_edits")).isEqualTo(false);
    assertThat(registration(form, event)).isEqualTo("CLOSED");
    problem(publicForm(form, "req-reopened"), 409, "FORM_CLOSED");
    problem(submit(form, "박하늘", "010-9876-5432", "req-new"), 409, "FORM_CLOSED");
    assertThat(editsOpenFor(participant)).isFalse();
    problem(edit(participant, form, "김하늘", "010-1234-5678"), 409, "EDITS_CLOSED");

    // The operator turns them on again from the registration settings.
    JsonNode opened =
        json.readTree(
            ok(
                patchForm(
                    form,
                    event,
                    "{\"acceptingApplications\":true,\"acceptingEdits\":true}",
                    "req-open-again")));
    assertThat(opened.get("registration").asString()).isEqualTo("OPEN");
    ok(publicForm(form, "req-open-again-read"));
    assertThat(editsOpenFor(participant)).isTrue();
  }

  @Test
  void endWithBothSwitchesAlreadyOffAuditsNothingExtra() throws Exception {
    Held event = openEvent("Quiet owner");
    Opened form = createForm(event);
    activate(event);
    ok(patchForm(form, event, "{\"acceptingEdits\":false}", "req-edits-off"));

    ok(lifecycle(event, "end", "{\"expectedLifecycleVersion\":1}"));

    JsonNode detail =
        json.readTree(
            jdbc.queryForObject(
                "SELECT detail::text FROM audit_logs WHERE event_id = ? AND action = 'EVENT_END'",
                String.class,
                event.eventId));
    assertThat(detail.has("registrationClosed")).isFalse();
  }

  @Test
  void anActiveEventPastItsEndDateTakesNoApplicationsOrEdits() throws Exception {
    Held event = openEvent("Date owner");
    Opened form = createForm(event);
    activate(event);
    ok(patchForm(form, event, "{\"acceptingApplications\":true}", "req-open"));
    LocalDate today = LocalDate.now(SEOUL);

    // The last day itself is still open.
    endsOn(event, today);
    assertThat(registration(form, event)).isEqualTo("OPEN");
    applied(form, "김하늘", "010-1234-5678");
    Cookie participant = signIn(form, "김하늘", "010-1234-5678");
    assertThat(editsOpenFor(participant)).isTrue();

    // From midnight after the last day: closed for everyone, though the event is still ACTIVE.
    endsOn(event, today.minusDays(1));
    assertThat(
            jdbc.queryForObject(
                "SELECT lifecycle_status FROM events WHERE id = ?", String.class, event.eventId))
        .isEqualTo("ACTIVE");
    assertThat(registration(form, event)).isEqualTo("CLOSED");
    assertThat(listedRegistration(form, event)).isEqualTo("CLOSED");
    String closed = problem(publicForm(form, "req-past"), 409, "FORM_CLOSED");
    assertThat(json.readTree(closed).has("opensAt")).isFalse();
    problem(submit(form, "박하늘", "010-9876-5432", "req-new"), 409, "FORM_CLOSED");
    // Resubmitting with the same phone is refused before it becomes an edit.
    problem(submit(form, "김하늘", "010-1234-5678", "req-resubmit"), 409, "FORM_CLOSED");
    assertThat(editsOpenFor(participant)).isFalse();
    problem(edit(participant, form, "김하늘", "010-1234-5678"), 409, "EDITS_CLOSED");
    assertThat(applicationCount(form.eventId)).isEqualTo(1);
    // The stored switches are left as they are; the date alone closes it.
    assertThat(stored(form, "accepting_applications")).isEqualTo(true);
    assertThat(stored(form, "accepting_edits")).isEqualTo(true);
  }

  private void endsOn(Held event, LocalDate last) {
    jdbc.update(
        "UPDATE events SET start_date = ?, end_date = ? WHERE id = ?",
        last.minusDays(1),
        last,
        event.eventId);
  }

  private void applied(Opened form, String name, String phone) throws Exception {
    mvc.perform(submit(form, name, phone, "req-apply-" + phone)).andExpect(status().isCreated());
  }

  private Cookie signIn(Opened form, String name, String phone) throws Exception {
    Cookie participant =
        mvc.perform(
                post("/api/v1/public/events/" + form.eventId + "/participant-sessions")
                    .cookie(csrf())
                    .header(CSRF_HEADER, CSRF)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        "{\"name\":\""
                            + name
                            + "\",\"phone\":\""
                            + phone
                            + "\",\"pin\":\"730914\"}"))
            .andExpect(status().isNoContent())
            .andReturn()
            .getResponse()
            .getCookie("SCENE_PSESSION");
    assertThat(participant).isNotNull();
    return participant;
  }

  private boolean editsOpenFor(Cookie participant) throws Exception {
    return json.readTree(
            ok(
                get("/api/v1/participant/application")
                    .cookie(participant)
                    .header("X-Request-Id", "r")))
        .get("acceptingEdits")
        .booleanValue();
  }

  private MockHttpServletRequestBuilder edit(
      Cookie participant, Opened form, String name, String phone) {
    return put("/api/v1/participant/application")
        .cookie(participant, csrf())
        .header(CSRF_HEADER, CSRF)
        .header("X-Request-Id", "req-edit")
        .contentType(MediaType.APPLICATION_JSON)
        .content(
            "{\"expectedRevision\":1,\"answers\":[{\"fieldId\":\""
                + form.nameId
                + "\",\"text\":\""
                + name
                + "\"},{\"fieldId\":\""
                + form.phoneId
                + "\",\"text\":\""
                + phone
                + "\"}]}");
  }

  private MockHttpServletRequestBuilder lifecycle(Held event, String command, String body) {
    return write(
        post("/api/v1/operator/events/" + event.eventId + "/" + command),
        event.owner,
        body,
        "req-" + command);
  }

  private String listedRegistration(Opened form, Held event) throws Exception {
    return json.readTree(
            ok(get("/api/v1/operator/events/" + form.eventId + "/forms").cookie(event.owner)))
        .get("items")
        .get(0)
        .get("registration")
        .asString();
  }

  private MockHttpServletRequestBuilder publicForm(Opened form, String requestId) {
    return get("/api/v1/public/events/" + form.eventId + "/forms/" + form.formId)
        .header("X-Request-Id", requestId);
  }

  private Object stored(Opened form, String column) {
    return jdbc.queryForObject(
        "SELECT " + column + " FROM forms WHERE id = ?", Object.class, form.formId);
  }

  private String registration(Opened form, Held event) throws Exception {
    return json.readTree(
            ok(
                get("/api/v1/operator/events/" + form.eventId + "/forms/" + form.formId)
                    .cookie(event.owner)))
        .get("registration")
        .asString();
  }

  private MockHttpServletRequestBuilder patchForm(
      Opened form, Held event, String body, String requestId) {
    return write(
        patch("/api/v1/operator/events/" + form.eventId + "/forms/" + form.formId),
        event.owner,
        body,
        requestId);
  }

  private MockHttpServletRequestBuilder submit(
      Opened form, String name, String phone, String requestId) {
    return post("/api/v1/public/events/" + form.eventId + "/forms/" + form.formId + "/applications")
        .cookie(csrf())
        .header(CSRF_HEADER, CSRF)
        .header("X-Request-Id", requestId)
        .contentType(MediaType.APPLICATION_JSON)
        .content(answers(form.nameId, name, form.phoneId, phone));
  }

  private void activate(Held event) throws Exception {
    ok(
        write(
            post("/api/v1/operator/events/" + event.eventId + "/activate"),
            event.owner,
            "{\"expectedLifecycleVersion\":0}",
            "req-activate"));
  }

  private String answers(UUID nameId, String name, UUID phoneId, String phone) {
    return "{\"pin\":\"730914\",\"answers\":["
        + "{\"fieldId\":\""
        + nameId
        + "\",\"text\":\""
        + name
        + "\"},"
        + "{\"fieldId\":\""
        + phoneId
        + "\",\"text\":\""
        + phone
        + "\"}]}";
  }

  private String ok(MockHttpServletRequestBuilder request) throws Exception {
    return mvc.perform(request)
        .andExpect(status().isOk())
        .andReturn()
        .getResponse()
        .getContentAsString();
  }

  private String problem(MockHttpServletRequestBuilder request, int httpStatus, String code)
      throws Exception {
    return mvc.perform(request)
        .andExpect(status().is(httpStatus))
        .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
        .andExpect(jsonPath("$.code").value(code))
        .andReturn()
        .getResponse()
        .getContentAsString();
  }

  private static MockHttpServletRequestBuilder write(
      MockHttpServletRequestBuilder request, Cookie session, String body, String requestId) {
    return request
        .cookie(session, csrf())
        .header(CSRF_HEADER, CSRF)
        .header("X-Request-Id", requestId)
        .contentType(MediaType.APPLICATION_JSON)
        .content(body);
  }

  private Opened createForm(Held event) throws Exception {
    String created =
        mvc.perform(
                write(
                    post("/api/v1/operator/events/" + event.eventId + "/forms"),
                    event.owner,
                    "{\"customLabel\":\"식사\"}",
                    "req-form"))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    JsonNode body = json.readTree(created);
    // 또래 is turned off here so these cases keep the two always-on SYSTEM questions (DEC-070).
    mvc.perform(
            write(
                patch(
                    "/api/v1/operator/events/"
                        + event.eventId
                        + "/forms/"
                        + body.get("formId").asString()
                        + "/fields/"
                        + body.get("fields").get(2).get("fieldId").asString()),
                event.owner,
                "{\"hidden\":true}",
                "req-cohort-off"))
        .andExpect(status().isOk());
    return new Opened(
        event.eventId,
        UUID.fromString(body.get("formId").asString()),
        UUID.fromString(body.get("fields").get(0).get("fieldId").asString()),
        UUID.fromString(body.get("fields").get(1).get("fieldId").asString()));
  }

  private Held openEvent(String memberName) throws Exception {
    UUID spaceId = UUID.randomUUID();
    UUID memberId = UUID.randomUUID();
    jdbc.update("INSERT INTO spaces (id, name) VALUES (?, ?)", spaceId, "Home");
    jdbc.update("INSERT INTO users (id, display_name) VALUES (?, ?)", memberId, memberName);
    jdbc.update(
        "INSERT INTO members (space_id, user_id, role) VALUES (?, ?, 'OWNER')", spaceId, memberId);
    Cookie owner =
        mvc.perform(
                post("/api/v1/operator/auth/login")
                    .cookie(csrf())
                    .header(CSRF_HEADER, CSRF)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"userId\":\"" + memberId + "\"}"))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getCookie(OPERATOR_COOKIE);
    assertThat(owner).isNotNull();
    String created =
        mvc.perform(
                write(
                    post("/api/v1/operator/spaces/" + spaceId + "/events"),
                    owner,
                    "{\"name\":\"행사\",\"startDate\":\"2060-03-01\",\"endDate\":\"2060-03-03\"}",
                    "req-" + memberName))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    return new Held(UUID.fromString(json.readTree(created).get("eventId").asString()), owner);
  }

  private static Cookie csrf() {
    return new Cookie(CSRF_COOKIE, CSRF);
  }

  private int applicationCount(UUID eventId) {
    return jdbc.queryForObject(
        "SELECT count(*) FROM applications WHERE event_id = ?", Integer.class, eventId);
  }

  private record Held(UUID eventId, Cookie owner) {}

  private record Opened(UUID eventId, UUID formId, UUID nameId, UUID phoneId) {}
}
