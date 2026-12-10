package app.scene.event.lifecycle;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.common.web.RequestIdFilter;
import app.scene.support.CheckIns;
import app.scene.support.MovableClock;
import app.scene.support.ParticipantSessions;
import app.scene.support.PostgresTestcontainer;
import jakarta.servlet.http.Cookie;
import java.time.Duration;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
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
 * DEC-111 (#917, #919): applications open and run in DRAFT, and ACTIVE is the on-site period the
 * event Owner starts from the first event day. Each case follows a row of the DEC-111 §2 table or a
 * paragraph of §3–§7. The application clock is moved; "today" is the Asia/Seoul date.
 */
@SpringBootTest
@Import({PostgresTestcontainer.class, MovableClock.Config.class})
class LifecycleSplitHttpIT {

  private static final String OPERATOR_COOKIE = "SCENE_SESSION";
  private static final String CSRF_COOKIE = "XSRF-TOKEN";
  private static final String CSRF_HEADER = "X-XSRF-TOKEN";
  private static final String CSRF = "csrf-token";

  /** The event days used throughout: 2027-01-22 to 2027-01-24. */
  private static final LocalDate START = LocalDate.of(2027, 1, 22);

  private static final LocalDate END = LocalDate.of(2027, 1, 24);

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;
  @Autowired MovableClock clock;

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

  @AfterEach
  void resetClock() {
    clock.reset();
  }

  // §2: 신청 열기·기간 저장, 공개 신청, 참가자 고치기·취소, 도착 QR, 체크인 in DRAFT.
  @Test
  void aDraftEventTakesApplicationsEditsAndWithdrawalsShowsTheQrAndRefusesCheckIn()
      throws Exception {
    on(START.minusDays(38));
    World w = world(START, END);
    Form form = form(w);

    JsonNode opened = json.readTree(ok(patchForm(w, form, "{\"acceptingApplications\":true}")));
    assertThat(opened.get("acceptingApplications").asBoolean()).isTrue();
    ok(patchForm(w, form, "{\"acceptingEdits\":true}"));
    String closes =
        START.minusDays(3).atStartOfDay(MovableClock.EVENT_ZONE).toOffsetDateTime().toString();
    ok(patchForm(w, form, "{\"opensAt\":null,\"closesAt\":\"" + closes + "\"}"));
    assertThat(lifecycleOf(w))
        .as("opening applications does not start the event")
        .isEqualTo("DRAFT");

    mvc.perform(submit(form, "김하늘", "010-1234-5678")).andExpect(status().isCreated());
    Cookie participant = signIn(form, "김하늘", "010-1234-5678");
    ok(edit(participant, form, "김바다", "010-1234-5678"));

    JsonNode qr = json.readTree(ok(get("/api/v1/participant/check-in").cookie(participant)));
    assertThat(qr.get("status").asString()).isEqualTo("AVAILABLE");
    assertThat(qr.get("code").asString()).startsWith("SCENE-CI1.");
    JsonNode refused =
        json.readTree(
            problem(checkIn(w, "QR", "\"code\":\"" + qr.get("code").asString() + "\""), 409));
    assertThat(refused.get("code").asString()).isEqualTo("INVALID_STATE_TRANSITION");
    assertThat(refused.get("eventStatus").asString()).isEqualTo("DRAFT");
    assertThat(count("SELECT count(*) FROM checkins WHERE event_id = ?", w.eventId)).isZero();

    mvc.perform(
            post("/api/v1/participant/application/withdraw")
                .cookie(participant, csrf())
                .header(CSRF_HEADER, CSRF)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{}"))
        .andExpect(status().isNoContent());
    assertThat(
            jdbc.queryForObject(
                "SELECT status FROM applications WHERE event_id = ? ORDER BY revision DESC LIMIT 1",
                String.class,
                w.eventId))
        .isEqualTo("WITHDRAWN");
  }

  // §2 with #907: opening still needs both dates; an ended event still refuses.
  @Test
  void openingNeedsTheDatesAndAnEventThatHasNotEnded() throws Exception {
    on(START.minusDays(38));
    World dateless = world(null, null);
    Form form = form(dateless);
    JsonNode required =
        json.readTree(problem(patchForm(dateless, form, "{\"acceptingApplications\":true}"), 409));
    assertThat(required.get("reason").asString()).isEqualTo("EVENT_PERIOD_REQUIRED");

    World ended = world(START, END);
    Form endedForm = form(ended);
    ok(command(ended, ended.owner, "end", "{\"expectedLifecycleVersion\":0}"));
    JsonNode refused =
        json.readTree(
            problem(patchForm(ended, endedForm, "{\"acceptingApplications\":true}"), 409));
    assertThat(refused.get("code").asString()).isEqualTo("INVALID_STATE_TRANSITION");
  }

  // §3: 행사 운영 시작 is the event Owner's, from the first event day through the last.
  @Test
  void activateOpensOnTheFirstDayThroughTheLastForTheOwnerOnly() throws Exception {
    on(START.minusDays(1));
    World noStart = world(null, null);
    assertRefused(activate(noStart, 0), "NO_START_DATE", null, null);

    World w = world(START, END);
    Form form = form(w);
    ok(patchForm(w, form, "{\"acceptingApplications\":true}"));
    assertRefused(activate(w, 0), "BEFORE_START_DATE", "startDate", START.toString());
    // The date comes before the version (DEC-111 §3 order).
    assertRefused(activate(w, 7), "BEFORE_START_DATE", "startDate", START.toString());

    on(END.plusDays(1));
    assertRefused(activate(w, 0), "AFTER_END_DATE", "endDate", END.toString());

    on(START);
    Cookie manager = w.operator("MANAGER");
    problem(command(w, manager, "activate", "{\"expectedLifecycleVersion\":0}"), 403);
    problem(activate(w, 7), 409, "CONCURRENT_MODIFICATION");

    JsonNode started = json.readTree(ok(activate(w, 0)));
    assertThat(started.get("outcome").asString()).isEqualTo("TRANSITIONED");
    assertThat(started.get("lifecycleStatus").asString()).isEqualTo("ACTIVE");
    assertThat(started.get("lifecycleVersion").asInt()).isEqualTo(1);
    assertThat(accepting(form)).as("the switches are left as they were").isTrue();

    // ALREADY_IN_STATE does not look at the date.
    on(START.minusDays(5));
    assertThat(json.readTree(ok(activate(w, 1))).get("outcome").asString())
        .isEqualTo("ALREADY_IN_STATE");

    on(END);
    World lastDay = world(START, END);
    assertThat(json.readTree(ok(activate(lastDay, 0))).get("lifecycleStatus").asString())
        .isEqualTo("ACTIVE");

    World openEnded = world(START, null);
    on(END.plusYears(1));
    assertThat(json.readTree(ok(activate(openEnded, 0))).get("lifecycleStatus").asString())
        .as("no end date never closes")
        .isEqualTo("ACTIVE");

    // The state comes before the date: an ended event is refused without a reason.
    World ended = world(START.plusYears(3), END.plusYears(3));
    ok(command(ended, ended.owner, "end", "{\"expectedLifecycleVersion\":0}"));
    JsonNode wrongState = json.readTree(problem(activate(ended, 1), 409));
    assertThat(wrongState.get("code").asString()).isEqualTo("INVALID_STATE_TRANSITION");
    assertThat(wrongState.get("currentStatus").asString()).isEqualTo("ENDED");
    assertThat(wrongState.has("reason")).isFalse();
  }

  // §4: 행사 종료 from DRAFT, with the DEC-109 switch close and audit.
  @Test
  void aDraftEventEndsAndItsApplicationsClose() throws Exception {
    on(START.minusDays(10));
    World w = world(START, END);
    Form form = form(w);
    ok(patchForm(w, form, "{\"acceptingApplications\":true}"));
    ok(patchForm(w, form, "{\"acceptingEdits\":true}"));

    JsonNode ended =
        json.readTree(ok(command(w, w.owner, "end", "{\"expectedLifecycleVersion\":0}")));
    assertThat(ended.get("lifecycleStatus").asString()).isEqualTo("ENDED");
    assertThat(accepting(form)).isFalse();
    assertThat(
            jdbc.queryForObject(
                "SELECT accepting_edits FROM forms WHERE id = ?", Boolean.class, form.formId))
        .isFalse();
    assertThat(
            jdbc.queryForObject(
                "SELECT detail->>'registrationClosed' FROM audit_logs"
                    + " WHERE event_id = ? AND action = 'EVENT_END'",
                String.class,
                w.eventId))
        .isEqualTo("true");
    assertThat(
            jdbc.queryForObject(
                "SELECT from_status || '>' || to_status FROM event_lifecycle_transitions"
                    + " WHERE event_id = ?",
                String.class,
                w.eventId))
        .isEqualTo("DRAFT>ENDED");
  }

  // §5: 다시 열기 goes back to DRAFT before the first day and to ACTIVE from it.
  @Test
  void reopenFollowsTheEventDate() throws Exception {
    on(START.minusDays(1));
    World w = world(START, END);
    ok(command(w, w.owner, "end", "{\"expectedLifecycleVersion\":0}"));
    JsonNode early = json.readTree(ok(reopen(w, 1)));
    assertThat(early.get("outcome").asString()).isEqualTo("TRANSITIONED");
    assertThat(early.get("lifecycleStatus").asString()).isEqualTo("DRAFT");
    assertThat(early.get("lifecycleVersion").asInt()).isEqualTo(2);
    assertThat(lifecycleOf(w)).isEqualTo("DRAFT");
    assertThat(lastTransitionTo(w)).isEqualTo("DRAFT");
    // Reopening again while it is already where it would go is ALREADY_IN_STATE.
    assertThat(json.readTree(ok(reopen(w, 2))).get("outcome").asString())
        .isEqualTo("ALREADY_IN_STATE");

    on(START);
    ok(command(w, w.owner, "end", "{\"expectedLifecycleVersion\":2}"));
    JsonNode onTheDay = json.readTree(ok(reopen(w, 3)));
    assertThat(onTheDay.get("lifecycleStatus").asString()).isEqualTo("ACTIVE");
    assertThat(lastTransitionTo(w)).isEqualTo("ACTIVE");

    World dateless = world(null, null);
    ok(command(dateless, dateless.owner, "end", "{\"expectedLifecycleVersion\":0}"));
    assertThat(json.readTree(ok(reopen(dateless, 1))).get("lifecycleStatus").asString())
        .isEqualTo("DRAFT");
  }

  // §7: moving an ACTIVE event's start past today sends it back to DRAFT.
  @Test
  void movingTheStartPastTodayReturnsAnActiveEventToDraft() throws Exception {
    on(START);
    World w = world(START, END);
    ok(activate(w, 0));

    // The end date alone, or a start that stays on or before today, leaves the state.
    ok(patchEvent(w, period(START, END.plusDays(1))));
    ok(patchEvent(w, period(START.minusDays(1), END)));
    assertThat(lifecycleOf(w)).isEqualTo("ACTIVE");
    assertThat(version(w)).isEqualTo(1);

    // No check-in, so no confirmation is needed.
    JsonNode moved = json.readTree(ok(patchEvent(w, period(START.plusDays(7), END.plusDays(7)))));
    assertThat(moved.get("lifecycleStatus").asString()).isEqualTo("DRAFT");
    assertThat(moved.get("lifecycleVersion").asInt()).isEqualTo(2);
    JsonNode audit = returnedAudit(w);
    assertThat(audit.get("cause").asString()).isEqualTo("START_DATE_MOVED");
    assertThat(audit.get("startDate").get("from").asString())
        .isEqualTo(START.minusDays(1).toString());
    assertThat(audit.get("startDate").get("to").asString()).isEqualTo(START.plusDays(7).toString());
    assertThat(audit.get("cancelledCheckIns").asInt()).isZero();

    // A DRAFT event that moves is not touched again.
    ok(patchEvent(w, period(START.plusDays(8), END.plusDays(8))));
    assertThat(version(w)).isEqualTo(2);
    assertThat(
            count(
                "SELECT count(*) FROM audit_logs WHERE event_id = ?"
                    + " AND action = 'EVENT_RETURNED_TO_DRAFT'",
                w.eventId))
        .isEqualTo(1);
  }

  // §7 with check-ins (user decision 2026-12-10 3): confirm, then every check-in is cancelled.
  @Test
  void movingTheStartWithCheckInsNeedsConfirmationThenCancelsThemAll() throws Exception {
    on(START);
    // An event that took applications before it had dates (#907) may store its first period with
    // applications in; it is ACTIVE here like one left that way, with two people arrived.
    World w = world(null, null);
    jdbc.update(
        "UPDATE events SET lifecycle_status = 'ACTIVE', lifecycle_version = 1 WHERE id = ?",
        w.eventId);
    Form form = form(w);
    UUID first = w.applicant(form, "김하늘", "010-1111-2222");
    UUID second = w.applicant(form, "박하늘", "010-3333-4444");
    UUID notArrived = w.applicant(form, "이하늘", "010-5555-6666");
    CheckIns.arrive(jdbc, w.spaceId, w.eventId, first, second);
    Cookie session = ParticipantSessions.open(jdbc, w.spaceId, w.eventId, first);
    assertThat(placement(session, "/api/v1/participant/group")).isEqualTo("NOT_PUBLISHED");
    assertThat(placement(session, "/api/v1/participant/rooms")).isEqualTo("NOT_PUBLISHED");

    String later = period(START.plusDays(7), END.plusDays(7));
    JsonNode asked = json.readTree(problem(patchEvent(w, later), 409, "CONFIRMATION_REQUIRED"));
    assertThat(asked.get("checkedInCount").asInt()).isEqualTo(2);
    assertThat(lifecycleOf(w)).isEqualTo("ACTIVE");
    assertThat(
            jdbc.queryForObject(
                "SELECT start_date FROM events WHERE id = ?", LocalDate.class, w.eventId))
        .as("nothing is stored before the confirmation")
        .isNull();
    assertThat(checkedIn(w)).isEqualTo(2);
    problem(
        patchEvent(
            w,
            "{\"startDate\":\""
                + START.plusDays(7)
                + "\",\"endDate\":\""
                + END.plusDays(7)
                + "\",\"confirmCheckInReset\":\"yes\"}"),
        400,
        "VALIDATION_FAILED");

    JsonNode moved =
        json.readTree(
            ok(
                patchEvent(
                    w,
                    "{\"startDate\":\""
                        + START.plusDays(7)
                        + "\",\"endDate\":\""
                        + END.plusDays(7)
                        + "\",\"confirmCheckInReset\":true}")));
    assertThat(moved.get("lifecycleStatus").asString()).isEqualTo("DRAFT");
    assertThat(moved.get("lifecycleVersion").asInt()).isEqualTo(2);

    // Cancelled like a desk cancel: rows stay, a log and an audit line per person, the reason.
    assertThat(checkedIn(w)).isZero();
    assertThat(
            jdbc.queryForList(
                "SELECT cancel_reason FROM checkins WHERE event_id = ?", String.class, w.eventId))
        .containsExactly("행사 날짜 변경", "행사 날짜 변경");
    assertThat(
            count(
                "SELECT count(*) FROM checkin_logs WHERE event_id = ? AND action = 'CANCELLED'"
                    + " AND reason = '행사 날짜 변경' AND idempotency_key LIKE 'reset:%'",
                w.eventId))
        .isEqualTo(2);
    assertThat(
            count(
                "SELECT count(*) FROM audit_logs WHERE event_id = ? AND action = 'CHECKIN_CANCELLED'"
                    + " AND actor_user_id = ?",
                w.eventId,
                w.ownerId))
        .isEqualTo(2);
    JsonNode audit = returnedAudit(w);
    assertThat(audit.get("cause").asString()).isEqualTo("START_DATE_MOVED");
    assertThat(audit.get("startDate").get("from").isNull()).isTrue();
    assertThat(audit.get("cancelledCheckIns").asInt()).isEqualTo(2);

    // DEC-110: back to before check-in, so group and rooms wait again.
    assertThat(placement(session, "/api/v1/participant/group")).isEqualTo("BEFORE_CHECK_IN");
    assertThat(placement(session, "/api/v1/participant/rooms")).isEqualTo("BEFORE_CHECK_IN");
    // The session, the application and the QR stay; the desk waits for the new first day.
    JsonNode qr = json.readTree(ok(get("/api/v1/participant/check-in").cookie(session)));
    assertThat(qr.get("status").asString()).isEqualTo("AVAILABLE");
    assertThat(qr.get("checkedIn").asBoolean()).isFalse();
    JsonNode desk =
        json.readTree(
            problem(checkIn(w, "MANUAL", "\"participantId\":\"" + notArrived + "\""), 409));
    assertThat(desk.get("eventStatus").asString()).isEqualTo("DRAFT");

    // The history reads the line (EVENT_RETURNED_TO_DRAFT) next to the cancels.
    List<String> kinds = new ArrayList<>();
    for (JsonNode item :
        json.readTree(ok(get("/api/v1/operator/events/" + w.eventId + "/history").cookie(w.owner)))
            .get("items")) {
      kinds.add(item.get("kind").asString());
    }
    assertThat(kinds).contains("EVENT_RETURNED_TO_DRAFT", "CHECKIN_CANCELLED");
  }

  // §7 on the #916 날짜 옮기기 path: the same return to DRAFT, with the shift's own confirmation.
  @Test
  void shiftingAnActiveEventPastTodayReturnsItToDraftToo() throws Exception {
    on(START);
    World w = world(START, END);
    Form form = form(w);
    ok(activate(w, 0));
    UUID first = w.applicant(form, "김하늘", "010-1111-2222");
    UUID second = w.applicant(form, "박하늘", "010-3333-4444");
    CheckIns.arrive(jdbc, w.spaceId, w.eventId, first, second);

    // Moving earlier keeps the first day behind today: still ACTIVE (check-ins still reset, #916).
    JsonNode earlier =
        json.readTree(
            ok(
                shift(
                    w,
                    "{\"startDate\":\""
                        + START.minusDays(1)
                        + "\",\"confirmCheckInReset\":true}")));
    assertThat(earlier.get("lifecycleStatus").asString()).isEqualTo("ACTIVE");
    assertThat(lifecycleOf(w)).isEqualTo("ACTIVE");
    CheckIns.arrive(jdbc, w.spaceId, w.eventId, first, second);

    String later = "{\"startDate\":\"" + START.plusDays(7) + "\"}";
    JsonNode asked = json.readTree(problem(shift(w, later), 409, "CONFIRMATION_REQUIRED"));
    assertThat(asked.get("checkedInCount").asInt()).isEqualTo(2);
    assertThat(lifecycleOf(w)).isEqualTo("ACTIVE");

    JsonNode moved =
        json.readTree(
            ok(
                shift(
                    w,
                    "{\"startDate\":\"" + START.plusDays(7) + "\",\"confirmCheckInReset\":true}")));
    assertThat(moved.get("lifecycleStatus").asString()).isEqualTo("DRAFT");
    assertThat(moved.get("lifecycleVersion").asInt()).isEqualTo(2);
    assertThat(checkedIn(w)).isZero();
    JsonNode audit = returnedAudit(w);
    assertThat(audit.get("cause").asString()).isEqualTo("START_DATE_MOVED");
    assertThat(audit.get("startDate").get("to").asString()).isEqualTo(START.plusDays(7).toString());
    assertThat(audit.get("cancelledCheckIns").asInt()).isEqualTo(2);
    assertThat(
            jdbc.queryForObject(
                "SELECT (detail->>'cancelledCheckIns')::int FROM audit_logs WHERE event_id = ?"
                    + " AND action = 'EVENT_DATES_SHIFTED' ORDER BY occurred_at DESC LIMIT 1",
                Integer.class,
                w.eventId))
        .as("the shift's own line counts the same cancels once")
        .isEqualTo(2);
    assertThat(
            count(
                "SELECT count(*) FROM checkin_logs WHERE event_id = ? AND action = 'CANCELLED'",
                w.eventId))
        .as("two from the first shift, two from this one, none twice")
        .isEqualTo(4);
  }

  private void assertRefused(
      MockHttpServletRequestBuilder request, String reason, String dateKey, String date)
      throws Exception {
    JsonNode body = json.readTree(problem(request, 409, "INVALID_STATE_TRANSITION"));
    assertThat(body.get("reason").asString()).isEqualTo(reason);
    assertThat(body.get("currentStatus").asString()).isEqualTo("DRAFT");
    if (dateKey != null) {
      assertThat(body.get(dateKey).asString()).isEqualTo(date);
    }
  }

  private void on(LocalDate day) {
    clock.travelTo(MovableClock.startOf(day).plus(Duration.ofHours(12)));
  }

  private static String period(LocalDate start, LocalDate end) {
    return "{\"startDate\":\"" + start + "\",\"endDate\":\"" + end + "\"}";
  }

  private String lifecycleOf(World w) {
    return jdbc.queryForObject(
        "SELECT lifecycle_status FROM events WHERE id = ?", String.class, w.eventId);
  }

  private int version(World w) {
    return jdbc.queryForObject(
        "SELECT lifecycle_version FROM events WHERE id = ?", Integer.class, w.eventId);
  }

  private String lastTransitionTo(World w) {
    return jdbc.queryForObject(
        "SELECT to_status FROM event_lifecycle_transitions WHERE event_id = ?"
            + " ORDER BY occurred_at DESC, id DESC LIMIT 1",
        String.class,
        w.eventId);
  }

  private JsonNode returnedAudit(World w) {
    return json.readTree(
        jdbc.queryForObject(
            "SELECT detail::text FROM audit_logs WHERE event_id = ?"
                + " AND action = 'EVENT_RETURNED_TO_DRAFT' ORDER BY occurred_at DESC LIMIT 1",
            String.class,
            w.eventId));
  }

  private int checkedIn(World w) {
    return count(
        "SELECT count(*) FROM checkins WHERE event_id = ? AND status = 'CHECKED_IN'", w.eventId);
  }

  private int count(String sql, Object... args) {
    return jdbc.queryForObject(sql, Integer.class, args);
  }

  private boolean accepting(Form form) {
    return Boolean.TRUE.equals(
        jdbc.queryForObject(
            "SELECT accepting_applications FROM forms WHERE id = ?", Boolean.class, form.formId));
  }

  private String placement(Cookie session, String path) throws Exception {
    return json.readTree(ok(get(path).cookie(session))).get("status").asString();
  }

  private MockHttpServletRequestBuilder activate(World w, int version) {
    return command(w, w.owner, "activate", "{\"expectedLifecycleVersion\":" + version + "}");
  }

  private MockHttpServletRequestBuilder reopen(World w, int version) {
    return command(
        w,
        w.owner,
        "reopen",
        "{\"expectedLifecycleVersion\":" + version + ",\"reason\":\"다시 준비\"}");
  }

  private MockHttpServletRequestBuilder command(
      World w, Cookie actor, String command, String body) {
    return write(post("/api/v1/operator/events/" + w.eventId + "/" + command), actor, body);
  }

  private MockHttpServletRequestBuilder shift(World w, String body) {
    return write(post("/api/v1/operator/events/" + w.eventId + "/shift-dates"), w.owner, body);
  }

  private MockHttpServletRequestBuilder patchEvent(World w, String body) {
    return write(patch("/api/v1/operator/events/" + w.eventId), w.owner, body);
  }

  private MockHttpServletRequestBuilder patchForm(World w, Form form, String body) {
    return write(
        patch("/api/v1/operator/events/" + w.eventId + "/forms/" + form.formId), w.owner, body);
  }

  private MockHttpServletRequestBuilder checkIn(World w, String mode, String target) {
    return write(
            post("/api/v1/operator/events/" + w.eventId + "/check-ins"),
            w.owner,
            "{\"mode\":\"" + mode + "\"," + target + "}")
        .header("Idempotency-Key", UUID.randomUUID().toString());
  }

  private MockHttpServletRequestBuilder submit(Form form, String name, String phone) {
    return post("/api/v1/public/events/" + form.eventId + "/forms/" + form.formId + "/applications")
        .cookie(csrf())
        .header(CSRF_HEADER, CSRF)
        .header("X-Request-Id", "req-apply")
        .contentType(MediaType.APPLICATION_JSON)
        .content(
            "{\"birthDate\":\"20050315\",\"answers\":[{\"fieldId\":\""
                + form.nameId
                + "\",\"text\":\""
                + name
                + "\"},{\"fieldId\":\""
                + form.phoneId
                + "\",\"text\":\""
                + phone
                + "\"}]}");
  }

  private Cookie signIn(Form form, String name, String phone) throws Exception {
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
                            + "\",\"birthDate\":\"20050315\"}"))
            .andExpect(status().isNoContent())
            .andReturn()
            .getResponse()
            .getCookie(ParticipantSessions.COOKIE);
    assertThat(participant).isNotNull();
    return participant;
  }

  private MockHttpServletRequestBuilder edit(
      Cookie participant, Form form, String name, String phone) {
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

  private String ok(MockHttpServletRequestBuilder request) throws Exception {
    return mvc.perform(request)
        .andExpect(status().isOk())
        .andReturn()
        .getResponse()
        .getContentAsString();
  }

  private String problem(MockHttpServletRequestBuilder request, int httpStatus) throws Exception {
    ResultActions result =
        mvc.perform(request)
            .andExpect(status().is(httpStatus))
            .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON));
    return result.andReturn().getResponse().getContentAsString();
  }

  private String problem(MockHttpServletRequestBuilder request, int httpStatus, String code)
      throws Exception {
    return mvc.perform(request)
        .andExpect(status().is(httpStatus))
        .andExpect(jsonPath("$.code").value(code))
        .andReturn()
        .getResponse()
        .getContentAsString();
  }

  private static MockHttpServletRequestBuilder write(
      MockHttpServletRequestBuilder request, Cookie session, String body) {
    return request
        .cookie(session, csrf())
        .header(CSRF_HEADER, CSRF)
        .header("X-Request-Id", "req-" + UUID.randomUUID())
        .contentType(MediaType.APPLICATION_JSON)
        .content(body);
  }

  private static Cookie csrf() {
    return new Cookie(CSRF_COOKIE, CSRF);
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

  /** A space whose owner created a DRAFT event with the given days. */
  private World world(LocalDate start, LocalDate end) throws Exception {
    UUID spaceId = UUID.randomUUID();
    UUID ownerId = UUID.randomUUID();
    jdbc.update("INSERT INTO spaces (id, name) VALUES (?, 'Home')", spaceId);
    jdbc.update("INSERT INTO users (id, display_name) VALUES (?, 'Owner')", ownerId);
    jdbc.update(
        "INSERT INTO members (space_id, user_id, role) VALUES (?, ?, 'OWNER')", spaceId, ownerId);
    Cookie owner = login(ownerId);
    StringBuilder body = new StringBuilder("{\"name\":\"수련회\"");
    if (start != null) {
      body.append(",\"startDate\":\"").append(start).append('"');
    }
    if (end != null) {
      body.append(",\"endDate\":\"").append(end).append('"');
    }
    String created =
        mvc.perform(
                write(post("/api/v1/operator/spaces/" + spaceId + "/events"), owner, body + "}"))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    UUID eventId = UUID.fromString(json.readTree(created).get("eventId").asString());
    return new World(spaceId, eventId, ownerId, owner);
  }

  /** The event's form with 또래 off, so the two SYSTEM questions are the whole form. */
  private Form form(World w) throws Exception {
    String created =
        mvc.perform(
                write(
                    post("/api/v1/operator/events/" + w.eventId + "/forms"),
                    w.owner,
                    "{\"customLabel\":\"식사\"}"))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    JsonNode body = json.readTree(created);
    ok(
        write(
            patch(
                "/api/v1/operator/events/"
                    + w.eventId
                    + "/forms/"
                    + body.get("formId").asString()
                    + "/fields/"
                    + body.get("fields").get(2).get("fieldId").asString()),
            w.owner,
            "{\"hidden\":true}"));
    return new Form(
        w.eventId,
        UUID.fromString(body.get("formId").asString()),
        UUID.fromString(body.get("fields").get(0).get("fieldId").asString()),
        UUID.fromString(body.get("fields").get(1).get("fieldId").asString()));
  }

  private record Form(UUID eventId, UUID formId, UUID nameId, UUID phoneId) {}

  private final class World {
    final UUID spaceId;
    final UUID eventId;
    final UUID ownerId;
    final Cookie owner;

    World(UUID spaceId, UUID eventId, UUID ownerId, Cookie owner) {
      this.spaceId = spaceId;
      this.eventId = eventId;
      this.ownerId = ownerId;
      this.owner = owner;
    }

    /** Another operator of this event with {@code role}, signed in. */
    Cookie operator(String role) throws Exception {
      UUID id = UUID.randomUUID();
      jdbc.update("INSERT INTO users (id, display_name) VALUES (?, ?)", id, role);
      jdbc.update(
          "INSERT INTO members (space_id, user_id, role) VALUES (?, ?, 'MEMBER')", spaceId, id);
      jdbc.update(
          "INSERT INTO event_users (space_id, event_id, user_id, role) VALUES (?, ?, ?, ?)",
          spaceId,
          eventId,
          id,
          role);
      return login(id);
    }

    /** A participant with one SUBMITTED application, inserted by SQL. */
    UUID applicant(Form form, String name, String phone) {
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
          form.formId,
          id);
      return id;
    }
  }
}
