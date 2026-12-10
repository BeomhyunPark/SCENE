package app.scene.event.dateshift;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.common.web.RequestIdFilter;
import app.scene.support.PostgresTestcontainer;
import jakarta.servlet.http.Cookie;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import javax.sql.DataSource;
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
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * 신청이 들어온 뒤에도 일수가 같으면 행사 날짜를 통째로 옮긴다 (#916, DEC-092 Follow-up 2026-12-10). 옮긴 뒤 신청서 설정·자동 질문·현재
 * 답·식수 현황·도착 명단·참가자 일정·알림·신청 창·기록이 모두 새 날짜 기준이고, 지난 판 답은 그대로다. 일수가 다르거나 체크인이 있거나 끝난 행사면 아무것도 바꾸지
 * 않는다.
 */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class EventDateShiftHttpIT {

  private static final String OPERATOR_COOKIE = "SCENE_SESSION";
  private static final String PARTICIPANT_COOKIE = "SCENE_PSESSION";
  private static final String CSRF_COOKIE = "XSRF-TOKEN";
  private static final String CSRF_HEADER = "X-XSRF-TOKEN";
  private static final String CSRF = "csrf-token";

  /** Friday to Sunday: dinner and worship, three meals and worship, breakfast. */
  private static final String SCHEDULE =
      "[{\"breakfast\":false,\"lunch\":false,\"dinner\":true,\"worship\":true},"
          + "{\"breakfast\":true,\"lunch\":true,\"dinner\":true,\"worship\":true},"
          + "{\"breakfast\":true,\"lunch\":false,\"dinner\":false,\"worship\":false}]";

  /** Partial attendees give arrival and departure times and choose nights and meals (SLOTS). */
  private static final String SETUP =
      "{\"gender\":false,\"middleGroup\":false,\"cell\":false,"
          + "\"attendance\":{\"partial\":true,\"worshipOnly\":false,\"mode\":\"SLOTS\"},"
          + "\"schedule\":"
          + SCHEDULE
          + ",\"transport\":{\"groupBus\":false,\"worshipShuttle\":false,\"car\":false,"
          + "\"publicTransit\":false,\"support\":false}}";

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;
  @Autowired DataSource dataSource;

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
  void shiftingMovesTheSetupTheCurrentAnswersAndEveryDatedView() throws Exception {
    Form f = openForm("Shift owner");
    Cookie garam =
        f.submit(
            "가람",
            1,
            values(
                "ATTENDANCE", opt("opt_partial"),
                "ARRIVAL_AT", "{\"dateTime\":\"2027-01-22T21:00\"}",
                "DEPARTURE_AT", "{\"dateTime\":\"2027-01-24T10:00\"}",
                "LODGING", opts("opt_n1", "opt_n2"),
                "MEALS", opts("opt_d2_breakfast", "opt_d2_lunch")));
    f.submit("보라", 2, values("ATTENDANCE", opt("opt_full")));
    // 가람 changes the arrival once: revision 1 stays SUPERSEDED with the first answer.
    edit(
        f,
        garam,
        1,
        values(
            "ATTENDANCE", opt("opt_partial"),
            "ARRIVAL_AT", "{\"dateTime\":\"2027-01-23T19:30\"}",
            "DEPARTURE_AT", "{\"dateTime\":\"2027-01-24T10:00\"}",
            "LODGING", opts("opt_n2"),
            "MEALS", opts("opt_d2_dinner", "opt_d2_worship", "opt_d3_breakfast")));
    String firstRevisionArrival = answerOf(f, "가람", 1, "ARRIVAL_AT");
    long scheduleFeed = feed(f, "schedule");
    long homeFeed = feed(f, "home");

    JsonNode event = shift(f.event, "{\"startDate\":\"2027-02-26\"}", 200);

    assertThat(event.get("startDate").asString()).isEqualTo("2027-02-26");
    assertThat(event.get("endDate").asString()).isEqualTo("2027-02-28");
    // The form setup keeps its day table and its lock; dated wording and ranges follow.
    JsonNode form = f.detail();
    assertThat(form.get("locked").booleanValue()).isTrue();
    assertThat(form.get("setup").get("schedule")).isEqualTo(json.readTree(SCHEDULE));
    JsonNode generatedFor = form.get("setup").get("generatedFor");
    assertThat(generatedFor.get("startDate").asString()).isEqualTo("2027-02-26");
    assertThat(generatedFor.get("endDate").asString()).isEqualTo("2027-02-28");
    JsonNode arrival = field(form, "ARRIVAL_AT").get("config");
    assertThat(arrival.get("min").asString()).isEqualTo("2027-02-26T00:00");
    assertThat(arrival.get("max").asString()).isEqualTo("2027-02-28T23:59");
    assertThat(field(form, "MEALS").get("config").get("options").get(0).get("group").asString())
        .isEqualTo("2월 26일 (금)");
    assertThat(field(form, "LODGING").get("config").get("options").get(1).get("label").asString())
        .isEqualTo("둘째 밤 (2월 27일 (토))");
    assertThat(form.get("fields").toString()).doesNotContain("1월 2", "2027-01-");

    // Current answers move by the same days and keep their time; day-numbered answers stay.
    assertThat(answerOf(f, "가람", 2, "ARRIVAL_AT"))
        .isEqualTo("{\"dateTime\": \"2027-02-27T19:30\"}");
    assertThat(answerOf(f, "가람", 2, "DEPARTURE_AT"))
        .isEqualTo("{\"dateTime\": \"2027-02-28T10:00\"}");
    assertThat(answerOf(f, "가람", 2, "LODGING")).isEqualTo("{\"optionIds\": [\"opt_n2\"]}");
    // The earlier revision keeps what was given then.
    assertThat(answerOf(f, "가람", 1, "ARRIVAL_AT")).isEqualTo(firstRevisionArrival);
    assertThat(firstRevisionArrival).contains("2027-01-22T21:00");

    // Meal counts, the check-in roster and the participant's schedule read the new dates.
    JsonNode meals = f.operatorRead("/meal-counts");
    assertThat(meals.get("days").get(0).get("date").asString()).isEqualTo("2027-02-26");
    assertThat(meals.toString()).doesNotContain("2027-01-2", "1월 2");
    String roster = f.operatorRead("/check-in-roster").toString();
    assertThat(roster).contains("2월 26일 (금)").doesNotContain("1월 2");
    JsonNode schedule = participantRead(garam, "/api/v1/participant/schedule");
    assertThat(schedule.toString())
        .contains("2027-02-26", "2027-02-28")
        .doesNotContain("2027-01-2");
    JsonNode mine = participantRead(garam, "/api/v1/participant/application");
    assertThat(mine.toString()).contains("2027-02-27T19:30").doesNotContain("2027-01-23");

    // Participants are told once, on the schedule screen; both feeds move.
    JsonNode inbox = participantRead(garam, "/api/v1/participant/notifications").get("items");
    assertThat(inbox.get(0).get("kind").asString()).isEqualTo("SCHEDULE_CHANGED");
    assertThat(inbox.get(0).get("title").asString()).isEqualTo("행사 날짜가 바뀌었어요");
    assertThat(inbox.get(0).get("body").asString()).isEqualTo("2월 26일 (금) ~ 2월 28일 (일)");
    assertThat(feed(f, "schedule")).isEqualTo(scheduleFeed + 1);
    assertThat(feed(f, "home")).isEqualTo(homeFeed + 1);

    // Audit and the event history hold who, when, and both periods.
    Map<String, Object> audit =
        jdbc.queryForMap(
            "SELECT actor_user_id, detail::text AS detail FROM audit_logs"
                + " WHERE event_id = ? AND action = 'EVENT_DATES_SHIFTED'",
            f.event.eventId);
    assertThat(audit.get("actor_user_id")).isEqualTo(f.event.ownerId);
    JsonNode detail = json.readTree((String) audit.get("detail"));
    assertThat(detail.get("fromStartDate").asString()).isEqualTo("2027-01-22");
    assertThat(detail.get("shiftDays").asInt()).isEqualTo(35);
    assertThat(detail.get("movedAnswers").asInt()).isEqualTo(2);
    assertThat(detail.get("notified").asInt()).isEqualTo(2);
    // The ACTIVE event also went back to DRAFT (DEC-111 §7) in the same save, so two lines share
    // the instant; each is found by its kind.
    JsonNode line = null;
    List<String> kinds = new ArrayList<>();
    for (JsonNode item : f.operatorRead("/history").get("items")) {
      kinds.add(item.get("kind").asString());
      if (line == null && "EVENT_DATES_SHIFTED".equals(item.get("kind").asString())) {
        line = item;
      }
    }
    assertThat(kinds).contains("EVENT_DATES_SHIFTED", "EVENT_RETURNED_TO_DRAFT");
    assertThat(line).isNotNull();
    assertThat(line.get("category").asString()).isEqualTo("PUBLICATION");
    assertThat(line.get("changedFields").toString())
        .isEqualTo("[\"2027-01-22~2027-01-24\",\"2027-02-26~2027-02-28\"]");

    // New answers are checked against the new range.
    f.rejected(
        "다솜",
        3,
        values(
            "ATTENDANCE",
            opt("opt_partial"),
            "ARRIVAL_AT",
            "{\"dateTime\":\"2027-01-23T19:30\"}",
            "DEPARTURE_AT",
            "{\"dateTime\":\"2027-01-24T10:00\"}",
            "MEALS",
            opts("opt_d2_lunch")));
    f.submit(
        "다솜",
        3,
        values(
            "ATTENDANCE",
            opt("opt_partial"),
            "ARRIVAL_AT",
            "{\"dateTime\":\"2027-02-27T09:00\"}",
            "DEPARTURE_AT",
            "{\"dateTime\":\"2027-02-28T10:00\"}",
            "MEALS",
            opts("opt_d2_lunch")));
  }

  @Test
  void theRegistrationPeriodStaysAndTheEndDateCloseFollowsTheNewEnd() throws Exception {
    Form f = openForm("Window owner");
    ok(
        write(
            patch(f.path()),
            f.event.owner,
            "{\"opensAt\":null,\"closesAt\":\"2027-01-10T18:00:00+09:00\"}"));
    f.submit("가람", 1, values("ATTENDANCE", opt("opt_full")));
    assertThat(f.detail().get("registration").asString()).isEqualTo("OPEN");

    // Moved into the past: the event's end date has passed, so the form is closed (DEC-109).
    shift(f.event, "{\"startDate\":\"2026-11-06\"}", 200);
    JsonNode closed = f.detail();
    assertThat(closed.get("registration").asString()).isEqualTo("CLOSED");
    assertThat(closed.get("closesAt").asString()).isEqualTo("2027-01-10T18:00:00+09:00");

    // Moved back after the end date: open again, the registration period untouched.
    shift(f.event, "{\"startDate\":\"2027-03-05\",\"endDate\":\"2027-03-07\"}", 200);
    assertThat(f.detail().get("registration").asString()).isEqualTo("OPEN");
    assertThat(f.detail().get("closesAt").asString()).isEqualTo("2027-01-10T18:00:00+09:00");
  }

  @Test
  void aDifferentLengthAnEndedEventOrNoPeriodChangesNothing() throws Exception {
    Form f = openForm("Refused owner");
    f.submit("가람", 1, values("ATTENDANCE", opt("opt_full")));
    String before = f.detail().toString();

    JsonNode days =
        shift(f.event, "{\"startDate\":\"2027-02-26\",\"endDate\":\"2027-02-27\"}", 409);
    assertThat(days.get("code").asString()).isEqualTo("EVENT_PERIOD_LOCKED");
    assertThat(days.get("reason").asString()).isEqualTo("DAYS_CHANGED");
    // PATCH keeps refusing any other period once applications are in (DEC-092 §5).
    JsonNode patched =
        body(
            mvc.perform(
                    write(
                        patch(eventPath(f.event, "")),
                        f.event.owner,
                        "{\"startDate\":\"2027-02-26\",\"endDate\":\"2027-02-28\"}"))
                .andExpect(status().isConflict()));
    assertThat(patched.get("code").asString()).isEqualTo("EVENT_PERIOD_LOCKED");

    jdbc.update("UPDATE events SET lifecycle_status = 'ENDED' WHERE id = ?", f.event.eventId);
    assertThat(shift(f.event, "{\"startDate\":\"2027-02-26\"}", 409).get("code").asString())
        .isEqualTo("EVENT_ENDED");
    jdbc.update("UPDATE events SET lifecycle_status = 'ARCHIVED' WHERE id = ?", f.event.eventId);
    assertThat(shift(f.event, "{\"startDate\":\"2027-02-26\"}", 409).get("code").asString())
        .isEqualTo("EVENT_ARCHIVED");
    jdbc.update("UPDATE events SET lifecycle_status = 'ACTIVE' WHERE id = ?", f.event.eventId);

    Cookie staff = f.event.operator("STAFF");
    mvc.perform(
            write(
                post(eventPath(f.event, "/shift-dates")), staff, "{\"startDate\":\"2027-02-26\"}"))
        .andExpect(status().isForbidden());
    shift(f.event, "{\"startDate\":\"26-02-2027\"}", 400);
    shift(f.event, "{\"startDate\":\"2027-02-26\",\"place\":\"서울\"}", 400);

    // The same start date is no change: no audit, no notification.
    assertThat(shift(f.event, "{\"startDate\":\"2027-01-22\"}", 200).get("endDate").asString())
        .isEqualTo("2027-01-24");
    assertThat(f.detail().toString()).isEqualTo(before);
    assertThat(storedStart(f.event)).isEqualTo(LocalDate.parse("2027-01-22"));
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM audit_logs WHERE event_id = ? AND action = ?",
                Long.class,
                f.event.eventId,
                "EVENT_DATES_SHIFTED"))
        .isZero();
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM notifications WHERE event_id = ?",
                Long.class,
                f.event.eventId))
        .isZero();

    Held empty = openEvent("No period owner");
    JsonNode noPeriod = shift(empty, "{\"startDate\":\"2027-02-26\"}", 409);
    assertThat(noPeriod.get("reason").asString()).isEqualTo("NO_PERIOD");
  }

  @Test
  void currentCheckInsAreCancelledWithTheMoveOnlyAfterAConfirm() throws Exception {
    Form f = openForm("Check-in owner");
    // Check-in takes place only on the event days (#901): yesterday to tomorrow, moved a day later.
    LocalDate today = LocalDate.now(java.time.ZoneId.of("Asia/Seoul"));
    jdbc.update(
        "UPDATE events SET start_date = ?, end_date = ? WHERE id = ?",
        today.minusDays(1),
        today.plusDays(1),
        f.event.eventId);
    String moved = "\"startDate\":\"" + today + "\"";
    f.submit("가람", 1, values("ATTENDANCE", opt("opt_full")));
    f.submit("보라", 2, values("ATTENDANCE", opt("opt_full")));
    f.submit("다솜", 3, values("ATTENDANCE", opt("opt_full")));
    UUID garam = participant(f, "가람");
    UUID bora = participant(f, "보라");
    UUID dasom = participant(f, "다솜");
    checkIn(f, garam);
    checkIn(f, bora);
    // A check-in the desk already cancelled is not counted again.
    String dasomCheckIn = checkIn(f, dasom);
    ok(
        write(
                post(eventPath(f.event, "/check-ins/" + dasomCheckIn + "/cancel")),
                f.event.owner,
                "{\"reason\":\"잘못 찍음\"}")
            .header("Idempotency-Key", "cancel-" + UUID.randomUUID()));

    JsonNode refused = shift(f.event, "{" + moved + "}", 409);
    assertThat(refused.get("code").asString()).isEqualTo("CONFIRMATION_REQUIRED");
    assertThat(refused.get("checkedInCount").asInt()).isEqualTo(2);
    assertThat(storedStart(f.event)).isEqualTo(today.minusDays(1));
    assertThat(checkInStatus(f, garam)).isEqualTo("CHECKED_IN");
    shift(f.event, "{" + moved + ",\"confirmCheckInReset\":\"yes\"}", 400);

    shift(f.event, "{" + moved + ",\"confirmCheckInReset\":true}", 200);
    assertThat(storedStart(f.event)).isEqualTo(today);

    // Cancelled the way the desk cancels: the row, a log with the reason, an audit line each.
    assertThat(checkInStatus(f, garam)).isEqualTo("CANCELLED");
    assertThat(checkInStatus(f, bora)).isEqualTo("CANCELLED");
    assertThat(
            jdbc.queryForList(
                "SELECT cancel_reason FROM checkins WHERE event_id = ? AND participant_id IN (?, ?)",
                String.class,
                f.event.eventId,
                garam,
                bora))
        .containsOnly("행사 날짜 변경");
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM checkin_logs WHERE event_id = ? AND action = 'CANCELLED'"
                    + " AND reason = '행사 날짜 변경' AND idempotency_key LIKE 'reset:%'",
                Long.class, f.event.eventId))
        .isEqualTo(2);
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM audit_logs WHERE event_id = ? AND action = 'CHECKIN_CANCELLED'"
                    + " AND detail ->> 'reason' = '행사 날짜 변경'",
                Long.class,
                f.event.eventId))
        .isEqualTo(2);
    JsonNode detail =
        json.readTree(
            jdbc.queryForObject(
                "SELECT detail::text FROM audit_logs WHERE event_id = ?"
                    + " AND action = 'EVENT_DATES_SHIFTED'",
                String.class,
                f.event.eventId));
    assertThat(detail.get("cancelledCheckIns").asInt()).isEqualTo(2);
    assertThat(f.operatorRead("/check-ins/summary").get("checkedIn").asInt()).isZero();
    // The history shows each cancel with the move.
    List<String> kinds = new ArrayList<>();
    for (JsonNode line : f.operatorRead("/history").get("items")) {
      kinds.add(line.get("kind").asString());
    }
    assertThat(kinds).containsSubsequence("EVENT_DATES_SHIFTED", "CHECKIN_CANCELLED");

    // People arrive again on the new dates.
    checkIn(f, garam);
    assertThat(checkInStatus(f, garam)).isEqualTo("CHECKED_IN");
  }

  @Test
  void theShiftWaitsWhileAParticipantHoldsTheFormRow() throws Exception {
    Form f = openForm("Lock owner");
    f.submit("가람", 1, values("ATTENDANCE", opt("opt_full")));
    try (Connection held = dataSource.getConnection()) {
      held.setAutoCommit(false);
      try (PreparedStatement lock =
          held.prepareStatement("SELECT 1 FROM forms WHERE id = ? FOR SHARE")) {
        lock.setObject(1, UUID.fromString(f.formId));
        lock.executeQuery();
      }
      CompletableFuture<Integer> shifted =
          CompletableFuture.supplyAsync(
              () -> {
                try {
                  return mvc.perform(
                          write(
                              post(eventPath(f.event, "/shift-dates")),
                              f.event.owner,
                              "{\"startDate\":\"2027-02-26\"}"))
                      .andReturn()
                      .getResponse()
                      .getStatus();
                } catch (Exception exception) {
                  throw new IllegalStateException(exception);
                }
              });
      boolean waited;
      try {
        shifted.get(1, TimeUnit.SECONDS);
        waited = false;
      } catch (TimeoutException expected) {
        waited = true;
      }
      assertThat(waited).as("the shift waits for the participant's share lock").isTrue();
      held.commit();
      assertThat(shifted.get(30, TimeUnit.SECONDS)).isEqualTo(200);
    }
    assertThat(storedStart(f.event)).isEqualTo(LocalDate.parse("2027-02-26"));
  }

  // ------------------------------------------------------------------ helpers

  /** Manual check-in at the desk; returns the check-in id. */
  private String checkIn(Form f, UUID participantId) throws Exception {
    MvcResult result =
        mvc.perform(
                write(
                        post(eventPath(f.event, "/check-ins")),
                        f.event.owner,
                        "{\"mode\":\"MANUAL\",\"participantId\":\"" + participantId + "\"}")
                    .header("Idempotency-Key", "in-" + UUID.randomUUID()))
            .andReturn();
    assertThat(result.getResponse().getStatus())
        .as(result.getResponse().getContentAsString())
        .isIn(200, 201);
    return jdbc.queryForObject(
            "SELECT id FROM checkins WHERE event_id = ? AND participant_id = ?",
            UUID.class,
            f.event.eventId,
            participantId)
        .toString();
  }

  private String checkInStatus(Form f, UUID participantId) {
    return jdbc.queryForObject(
        "SELECT status FROM checkins WHERE event_id = ? AND participant_id = ?",
        String.class,
        f.event.eventId,
        participantId);
  }

  private UUID participant(Form f, String name) {
    return jdbc.queryForObject(
        "SELECT id FROM participants WHERE event_id = ? AND name = ?",
        UUID.class,
        f.event.eventId,
        name);
  }

  private JsonNode shift(Held event, String body, int expected) throws Exception {
    MvcResult result =
        mvc.perform(write(post(eventPath(event, "/shift-dates")), event.owner, body)).andReturn();
    assertThat(result.getResponse().getStatus())
        .as(result.getResponse().getContentAsString())
        .isEqualTo(expected);
    return json.readTree(result.getResponse().getContentAsString());
  }

  private void edit(Form f, Cookie session, int revision, Map<String, String> values)
      throws Exception {
    List<String> answers = new ArrayList<>();
    answers.add(f.text("NAME", "가람"));
    answers.add(f.text("PHONE", "010-5555-0001"));
    answers.add(f.text("COHORT", "94"));
    values.forEach(
        (key, value) ->
            answers.add("{\"fieldId\":\"" + f.fieldIds.get(key) + "\",\"value\":" + value + "}"));
    answers.addAll(f.consent());
    ok(
        put("/api/v1/participant/application")
            .cookie(session, csrf())
            .header(CSRF_HEADER, CSRF)
            .contentType(MediaType.APPLICATION_JSON)
            .content(
                "{\"expectedRevision\":"
                    + revision
                    + ",\"answers\":["
                    + String.join(",", answers)
                    + "]}"));
  }

  /** The stored answer of {@code name}'s {@code revision} to the question {@code key}. */
  private String answerOf(Form f, String name, int revision, String key) {
    return jdbc.queryForObject(
        """
        SELECT a.value::text FROM answers a
        JOIN applications ap ON ap.id = a.application_id
        JOIN participants p ON p.id = ap.participant_id
        WHERE p.event_id = ? AND p.name = ? AND ap.revision = ? AND a.field_id = ?
        """,
        String.class,
        f.event.eventId,
        name,
        revision,
        UUID.fromString(f.fieldIds.get(key)));
  }

  private long feed(Form f, String column) {
    Long value =
        jdbc.queryForObject(
            "SELECT coalesce((SELECT "
                + column
                + " FROM participant_feed_versions WHERE event_id = ?), 0)",
            Long.class,
            f.event.eventId);
    return value == null ? 0 : value;
  }

  private JsonNode participantRead(Cookie session, String path) throws Exception {
    return json.readTree(ok(get(path).cookie(session)));
  }

  private LocalDate storedStart(Held event) {
    return jdbc.queryForObject(
        "SELECT start_date FROM events WHERE id = ?", LocalDate.class, event.eventId);
  }

  private static JsonNode field(JsonNode form, String presetKey) {
    for (JsonNode field : form.get("fields")) {
      if (presetKey.equals(field.get("presetKey").asString(null))) {
        return field;
      }
    }
    throw new AssertionError("no " + presetKey);
  }

  private final class Form {
    final Held event;
    final String formId;
    final Map<String, String> fieldIds = new LinkedHashMap<>();

    Form(Held event, String formId, JsonNode detail) {
      this.event = event;
      this.formId = formId;
      for (JsonNode field : detail.get("fields")) {
        JsonNode key =
            field.get("presetKey").isNull() ? field.get("systemKey") : field.get("presetKey");
        if (!key.isNull()) {
          fieldIds.put(key.asString(), field.get("fieldId").asString());
        }
      }
    }

    String path() {
      return eventPath(event, "/forms/" + formId);
    }

    JsonNode detail() throws Exception {
      return operatorRead("/forms/" + formId);
    }

    JsonNode operatorRead(String suffix) throws Exception {
      return json.readTree(ok(get(eventPath(event, suffix)).cookie(event.owner)));
    }

    /** Submits and returns the participant session cookie. */
    Cookie submit(String name, int number, Map<String, String> values) throws Exception {
      MvcResult result = mvc.perform(publicSubmit(name, number, values)).andReturn();
      assertThat(result.getResponse().getStatus())
          .as(result.getResponse().getContentAsString())
          .isEqualTo(201);
      Cookie cookie = result.getResponse().getCookie(PARTICIPANT_COOKIE);
      assertThat(cookie).isNotNull();
      return cookie;
    }

    void rejected(String name, int number, Map<String, String> values) throws Exception {
      mvc.perform(publicSubmit(name, number, values)).andExpect(status().isBadRequest());
    }

    private MockHttpServletRequestBuilder publicSubmit(
        String name, int number, Map<String, String> values) {
      List<String> answers = new ArrayList<>();
      answers.add(text("NAME", name));
      answers.add(text("PHONE", "010-5555-000" + number));
      answers.add(text("COHORT", "94"));
      values.forEach(
          (key, value) ->
              answers.add("{\"fieldId\":\"" + fieldIds.get(key) + "\",\"value\":" + value + "}"));
      answers.addAll(consent());
      return post("/api/v1/public/events/" + event.eventId + "/forms/" + formId + "/applications")
          .cookie(csrf())
          .header(CSRF_HEADER, CSRF)
          .contentType(MediaType.APPLICATION_JSON)
          .content("{\"birthDate\":\"20050315\",\"answers\":[" + String.join(",", answers) + "]}");
    }

    List<String> consent() {
      return fieldIds.containsKey("CONSENT")
          ? List.of("{\"fieldId\":\"" + fieldIds.get("CONSENT") + "\",\"value\":{\"value\":true}}")
          : List.of();
    }

    String text(String key, String value) {
      return "{\"fieldId\":\"" + fieldIds.get(key) + "\",\"text\":\"" + value + "\"}";
    }
  }

  /** An event of 2027-01-22..24 with the setup saved, ACTIVE, and taking applications. */
  private Form openForm(String ownerName) throws Exception {
    Held event = openEvent(ownerName);
    jdbc.update(
        "UPDATE events SET start_date = ?, end_date = ? WHERE id = ?",
        LocalDate.of(2027, 1, 22),
        LocalDate.of(2027, 1, 24),
        event.eventId);
    String forms = eventPath(event, "/forms");
    String formId =
        json.readTree(created(write(post(forms), event.owner, "{}"))).get("formId").asString();
    ok(write(put(forms + "/" + formId + "/setup"), event.owner, SETUP));
    ok(write(patch(forms + "/" + formId), event.owner, "{\"acceptingApplications\":true}"));
    // Opening no longer starts the event (DEC-111); the check-in case needs it ACTIVE, as the old
    // activate left it.
    jdbc.update(
        "UPDATE events SET lifecycle_status = 'ACTIVE', lifecycle_version = 1 WHERE id = ?",
        event.eventId);
    return new Form(
        event, formId, json.readTree(ok(get(forms + "/" + formId).cookie(event.owner))));
  }

  private static Map<String, String> values(String... pairs) {
    Map<String, String> out = new LinkedHashMap<>();
    for (int i = 0; i < pairs.length; i += 2) {
      out.put(pairs[i], pairs[i + 1]);
    }
    return out;
  }

  private static String opt(String id) {
    return "{\"optionId\":\"" + id + "\"}";
  }

  private static String opts(String... ids) {
    return "{\"optionIds\":[\"" + String.join("\",\"", ids) + "\"]}";
  }

  private static String eventPath(Held event, String suffix) {
    return "/api/v1/operator/events/" + event.eventId + suffix;
  }

  private static MockHttpServletRequestBuilder write(
      MockHttpServletRequestBuilder request, Cookie session, String body) {
    return request
        .cookie(session, csrf())
        .header(CSRF_HEADER, CSRF)
        .contentType(MediaType.APPLICATION_JSON)
        .content(body);
  }

  private JsonNode body(ResultActions actions) throws Exception {
    return json.readTree(actions.andReturn().getResponse().getContentAsString());
  }

  private String created(MockHttpServletRequestBuilder request) throws Exception {
    return mvc.perform(request)
        .andExpect(status().isCreated())
        .andReturn()
        .getResponse()
        .getContentAsString();
  }

  private String ok(MockHttpServletRequestBuilder request) throws Exception {
    MvcResult result = mvc.perform(request).andReturn();
    assertThat(result.getResponse().getStatus())
        .as(result.getResponse().getContentAsString())
        .isEqualTo(200);
    return result.getResponse().getContentAsString();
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

  private Held openEvent(String ownerName) throws Exception {
    UUID spaceId = UUID.randomUUID();
    jdbc.update("INSERT INTO spaces (id, name) VALUES (?, ?)", spaceId, "Home " + ownerName);
    UUID ownerId = UUID.randomUUID();
    jdbc.update("INSERT INTO users (id, display_name) VALUES (?, ?)", ownerId, ownerName);
    jdbc.update(
        "INSERT INTO members (space_id, user_id, role) VALUES (?, ?, 'OWNER')", spaceId, ownerId);
    Cookie owner = login(ownerId);
    String created =
        created(
            write(
                post("/api/v1/operator/spaces/" + spaceId + "/events"),
                owner,
                "{\"name\":\"겨울 수련회\"}"));
    return new Held(
        spaceId, UUID.fromString(json.readTree(created).get("eventId").asString()), ownerId, owner);
  }

  private final class Held {
    final UUID spaceId;
    final UUID eventId;
    final UUID ownerId;
    final Cookie owner;

    Held(UUID spaceId, UUID eventId, UUID ownerId, Cookie owner) {
      this.spaceId = spaceId;
      this.eventId = eventId;
      this.ownerId = ownerId;
      this.owner = owner;
    }

    /** A new operator of this event with {@code role}; returns the session cookie. */
    Cookie operator(String role) throws Exception {
      UUID userId = UUID.randomUUID();
      jdbc.update("INSERT INTO users (id, display_name) VALUES (?, ?)", userId, role);
      jdbc.update(
          "INSERT INTO members (space_id, user_id, role) VALUES (?, ?, 'MEMBER')", spaceId, userId);
      jdbc.update(
          "INSERT INTO event_users (space_id, event_id, user_id, role) VALUES (?, ?, ?, ?)",
          spaceId,
          eventId,
          userId,
          role);
      return login(userId);
    }
  }
}
