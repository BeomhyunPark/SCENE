package app.scene.event.form;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.common.web.RequestIdFilter;
import app.scene.support.PostgresTestcontainer;
import jakarta.servlet.http.Cookie;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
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
 * Registration period (DEC-095, #574). The switch wins toward closed, the period narrows it, and
 * the server decides on each request. Passing time is simulated by moving the stored times.
 */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class RegistrationPeriodHttpIT {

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

  private static final OffsetDateTime NOW =
      OffsetDateTime.now(ZoneOffset.ofHours(9)).truncatedTo(ChronoUnit.MINUTES);

  @Test
  void periodOpensAtItsTimeClosesAfterItAndKeepsThoseWhoApplied() throws Exception {
    Held event = openEvent("Period owner");
    Opened form = createForm(event);
    String opens = NOW.plusDays(1).toString();
    String closes = NOW.plusDays(10).toString();
    String period = "{\"opensAt\":\"" + opens + "\",\"closesAt\":\"" + closes + "\"}";

    // A reservation turns the switch on, so it needs an ACTIVE event like 신청 열기.
    problem(patchForm(form, event, period, "req-draft"), 409, "INVALID_STATE_TRANSITION");
    assertThat(stored(form, "opens_at")).isNull();
    activate(event);

    JsonNode scheduled = json.readTree(ok(patchForm(form, event, period, "req-period")));
    assertThat(scheduled.get("acceptingApplications").booleanValue()).isTrue();
    assertThat(scheduled.get("registration").asString()).isEqualTo("SCHEDULED");
    assertThat(scheduled.get("opensAt").asString()).isEqualTo(wire(NOW.plusDays(1)));
    assertThat(scheduled.get("closesAt").asString()).isEqualTo(wire(NOW.plusDays(10)));
    JsonNode listed = json.readTree(ok(operatorList(form, event)));
    assertThat(listed.get("items").get(0).get("registration").asString()).isEqualTo("SCHEDULED");
    assertThat(listed.get("items").get(0).get("opensAt").asString())
        .isEqualTo(wire(NOW.plusDays(1)));

    // Before the opening time: closed, and the body says when it opens.
    String before =
        problem(publicForm(form.eventId, form.formId, "req-before"), 409, "FORM_CLOSED");
    assertThat(json.readTree(before).get("opensAt").asString()).isEqualTo(wire(NOW.plusDays(1)));
    problem(submit(form, "김하늘", "010-1234-5678", "req-submit-before"), 409, "FORM_CLOSED");
    assertThat(applicationCount(form.eventId)).isZero();

    // The opening time passes: the next request is open, with nothing scheduled.
    move(form, "opens_at", NOW.minusMinutes(1));
    assertThat(registration(form, event)).isEqualTo("OPEN");
    ok(publicForm(form.eventId, form.formId, "req-during"));
    mvc.perform(submit(form, "김하늘", "010-1234-5678", "req-submit-during"))
        .andExpect(status().isCreated());
    assertThat(applicationCount(form.eventId)).isEqualTo(1);

    // The closing time passes: FORM_CLOSED without opensAt (A13 완료 조건).
    move(form, "closes_at", NOW.minusSeconds(1));
    assertThat(registration(form, event)).isEqualTo("CLOSED");
    String after = problem(publicForm(form.eventId, form.formId, "req-after"), 409, "FORM_CLOSED");
    assertThat(json.readTree(after).has("opensAt")).isFalse();
    problem(submit(form, "박하늘", "010-9876-5432", "req-submit-after"), 409, "FORM_CLOSED");
    assertThat(applicationCount(form.eventId)).isEqualTo(1);

    // Those who applied still come back and may edit: only "신청 수정 받기" counts (DEC-078 §6).
    Cookie participant =
        mvc.perform(
                post("/api/v1/public/events/" + form.eventId + "/participant-sessions")
                    .cookie(csrf())
                    .header(CSRF_HEADER, CSRF)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"name\":\"김하늘\",\"phone\":\"010-1234-5678\",\"pin\":\"730914\"}"))
            .andExpect(status().isNoContent())
            .andReturn()
            .getResponse()
            .getCookie("SCENE_PSESSION");
    assertThat(participant).isNotNull();
    String mine =
        ok(get("/api/v1/participant/application").cookie(participant).header("X-Request-Id", "r"));
    assertThat(json.readTree(mine).get("acceptingEdits").booleanValue()).isTrue();

    // 신청 열기 opens now: the passed closing time is cleared.
    JsonNode reopened =
        json.readTree(ok(patchForm(form, event, "{\"acceptingApplications\":true}", "req-open")));
    assertThat(reopened.get("registration").asString()).isEqualTo("OPEN");
    assertThat(reopened.get("closesAt").isNull()).isTrue();
    assertThat(reopened.get("opensAt").asString()).isEqualTo(wire(NOW.minusMinutes(1)));
  }

  @Test
  void switchWinsAndClearingKeepsTheCurrentState() throws Exception {
    Held event = openEvent("Switch owner");
    Opened form = createForm(event);
    activate(event);
    String later = "{\"opensAt\":\"" + NOW.plusDays(1) + "\",\"closesAt\":null}";

    ok(patchForm(form, event, later, "req-reserve"));
    // 예약 취소: the switch is off and the opening time still ahead is cleared (#698).
    JsonNode cancelled =
        json.readTree(ok(patchForm(form, event, "{\"acceptingApplications\":false}", "req-x")));
    assertThat(cancelled.get("registration").asString()).isEqualTo("CLOSED");
    assertThat(cancelled.get("opensAt").isNull()).isTrue();
    move(form, "opens_at", NOW.minusMinutes(1));
    assertThat(registration(form, event)).isEqualTo("CLOSED");
    problem(publicForm(form.eventId, form.formId, "req-off"), 409, "FORM_CLOSED");

    // 신청 열기 while scheduled opens now and drops the opening time still ahead.
    ok(patchForm(form, event, later, "req-reserve-again"));
    JsonNode now =
        json.readTree(ok(patchForm(form, event, "{\"acceptingApplications\":true}", "req-now")));
    assertThat(now.get("registration").asString()).isEqualTo("OPEN");
    assertThat(now.get("opensAt").isNull()).isTrue();

    // A closing time alone keeps it open until then.
    String closeOnly = "{\"opensAt\":null,\"closesAt\":\"" + NOW.plusDays(3) + "\"}";
    assertThat(
            json.readTree(ok(patchForm(form, event, closeOnly, "req-close")))
                .get("registration")
                .asString())
        .isEqualTo("OPEN");

    // Clearing both keeps what it is now: open stays open.
    String clear = "{\"opensAt\":null,\"closesAt\":null}";
    JsonNode cleared = json.readTree(ok(patchForm(form, event, clear, "req-clear-open")));
    assertThat(cleared.get("registration").asString()).isEqualTo("OPEN");
    assertThat(cleared.get("closesAt").isNull()).isTrue();

    // ...and scheduled (not open yet) becomes closed, so clearing never opens it by surprise.
    ok(patchForm(form, event, later, "req-reserve-third"));
    JsonNode clearedScheduled = json.readTree(ok(patchForm(form, event, clear, "req-clear-sch")));
    assertThat(clearedScheduled.get("registration").asString()).isEqualTo("CLOSED");
    assertThat(clearedScheduled.get("acceptingApplications").booleanValue()).isFalse();
  }

  @Test
  void cancellingClearsTheOpeningTimeAndKeepsTheClosingTimeShown() throws Exception {
    Held event = openEvent("Cancel owner");
    Opened form = createForm(event);
    activate(event);
    String period =
        "{\"opensAt\":\"" + NOW.plusDays(1) + "\",\"closesAt\":\"" + NOW.plusDays(5) + "\"}";
    ok(patchForm(form, event, period, "req-reserve"));

    // 예약 취소 (#698): only the closing time remains, and that is what the screen shows.
    JsonNode cancelled =
        json.readTree(
            ok(patchForm(form, event, "{\"acceptingApplications\":false}", "req-cancel")));
    assertThat(cancelled.get("registration").asString()).isEqualTo("CLOSED");
    assertThat(cancelled.get("opensAt").isNull()).isTrue();
    assertThat(cancelled.get("closesAt").asString()).isEqualTo(wire(NOW.plusDays(5)));
    assertThat(stored(form, "opens_at")).isNull();

    // 신청 열기 then uses the same closing time, nothing that was hidden comes back.
    JsonNode opened =
        json.readTree(ok(patchForm(form, event, "{\"acceptingApplications\":true}", "req-open")));
    assertThat(opened.get("registration").asString()).isEqualTo("OPEN");
    assertThat(opened.get("opensAt").isNull()).isTrue();
    assertThat(opened.get("closesAt").asString()).isEqualTo(wire(NOW.plusDays(5)));

    // 신청 닫기 after the opening time passed keeps that past opening time as it was.
    move(form, "opens_at", NOW.minusMinutes(1));
    JsonNode closed =
        json.readTree(ok(patchForm(form, event, "{\"acceptingApplications\":false}", "req-close")));
    assertThat(closed.get("opensAt").asString()).isEqualTo(wire(NOW.minusMinutes(1)));
    assertThat(closed.get("closesAt").asString()).isEqualTo(wire(NOW.plusDays(5)));
  }

  @Test
  void periodBodyIsChecked() throws Exception {
    Held event = openEvent("Check owner");
    Opened form = createForm(event);
    activate(event);
    String future = "\"" + NOW.plusDays(2) + "\"";
    String past = "\"" + NOW.minusMinutes(5) + "\"";

    invalid(form, event, "{\"opensAt\":" + future + "}", "closesAt");
    invalid(form, event, "{\"closesAt\":" + future + "}", "opensAt");
    invalid(
        form,
        event,
        "{\"opensAt\":null,\"closesAt\":" + future + ",\"acceptingApplications\":true}",
        "acceptingApplications");
    invalid(form, event, "{\"opensAt\":\"2026-12-15 09:00\",\"closesAt\":null}", "opensAt");
    invalid(form, event, "{\"opensAt\":9,\"closesAt\":null}", "opensAt");
    invalid(form, event, "{\"opensAt\":null,\"closesAt\":" + past + "}", "closesAt");
    invalid(form, event, "{\"opensAt\":" + future + ",\"closesAt\":" + future + "}", "closesAt");
    assertThat(stored(form, "opens_at")).isNull();
    assertThat(registration(form, event)).isEqualTo("CLOSED");
  }

  private void invalid(Opened form, Held event, String body, String field) throws Exception {
    mvc.perform(patchForm(form, event, body, "req-invalid"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"))
        .andExpect(jsonPath("$.errors[0].field").value(field));
  }

  private static String wire(OffsetDateTime time) {
    return time.withOffsetSameInstant(ZoneOffset.ofHours(9))
        .truncatedTo(ChronoUnit.MINUTES)
        .format(java.time.format.DateTimeFormatter.ofPattern("uuuu-MM-dd'T'HH:mm:ssXXX"));
  }

  private void move(Opened form, String column, OffsetDateTime time) {
    jdbc.update("UPDATE forms SET " + column + " = ? WHERE id = ?", time, form.formId);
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

  private MockHttpServletRequestBuilder operatorList(Opened form, Held event) {
    return get("/api/v1/operator/events/" + form.eventId + "/forms").cookie(event.owner);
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

  private MockHttpServletRequestBuilder publicForm(UUID eventId, UUID formId, String requestId) {
    return get("/api/v1/public/events/" + eventId + "/forms/" + formId)
        .header("X-Request-Id", requestId);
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
