package app.scene.event.checkin;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.common.web.RequestIdFilter;
import app.scene.support.MovableClock;
import app.scene.support.PostgresTestcontainer;
import jakarta.servlet.http.Cookie;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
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
 * 귀가 (#964, DEC-117, api.md "귀가"): record, replay, cancel, the arrival rule, the roster's {@code
 * departure} and the summary's numbers, and a withdraw taking the departure with the arrival. The
 * event starts today, so day 1 is today and day 2 tomorrow.
 */
@SpringBootTest
@Import({PostgresTestcontainer.class, MovableClock.Config.class})
class DepartureHttpIT {

  private static final String OPERATOR_COOKIE = "SCENE_SESSION";
  private static final String CSRF_COOKIE = "XSRF-TOKEN";
  private static final String CSRF_HEADER = "X-XSRF-TOKEN";
  private static final String CSRF = "csrf-token";

  /** Three days: dinner and worship, three meals and worship, breakfast. */
  private static final String SCHEDULE =
      "[{\"breakfast\":false,\"lunch\":false,\"dinner\":true,\"worship\":true},"
          + "{\"breakfast\":true,\"lunch\":true,\"dinner\":true,\"worship\":true},"
          + "{\"breakfast\":true,\"lunch\":false,\"dinner\":false,\"worship\":false}]";

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;
  @Autowired MovableClock clock;
  @Autowired CheckInCodes codes;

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
  void realClock() {
    clock.reset();
  }

  @Test
  void theDeskRecordsADepartureAndTheRosterAndSummaryFollow() throws Exception {
    Held event = openEvent("Departure owner", LocalDate.now(ZoneId.of("Asia/Seoul")));
    Form form = setupForm(event);
    String garam = form.submit("가람", 1, values("ATTENDANCE", opt("opt_full")));
    // Leaves tonight after the worship: due today.
    String mir = form.submit("미르", 2, range("opt_d1_dinner", "opt_d1_worship"));
    // Leaves tomorrow after lunch: leaving, not due yet.
    String dasom = form.submit("다솜", 3, range("opt_d1_dinner", "opt_d2_lunch"));
    String nuri = form.submit("누리", 4, range("opt_d1_dinner", "opt_d1_worship"));
    checkIn(event, garam);
    checkIn(event, mir);
    checkIn(event, dasom);
    int audits = audits(event);

    JsonNode summary = summary(event);
    assertThat(summary.get("departure").get("departed").asLong()).isZero();
    assertThat(summary.get("departure").get("due").asLong()).isEqualTo(1);
    JsonNode all = roster(event, "");
    assertThat(item(all, garam).get("departure").isNull()).isTrue();
    // Not checked in: nothing about leaving yet.
    assertThat(item(all, nuri).get("departure").isNull()).isTrue();
    JsonNode due = item(all, mir).get("departure");
    assertThat(due.propertyNames())
        .containsExactly(
            "status",
            "slot",
            "departureId",
            "method",
            "departedAt",
            "departedByDisplayName",
            "pickedUpBy");
    assertThat(due.get("pickedUpBy").isNull()).isTrue();
    assertThat(due.get("status").asString()).isEqualTo("DUE");
    assertThat(due.get("slot").get("slotId").asString()).isEqualTo("opt_d1_worship");
    assertThat(item(all, dasom).get("departure").get("status").asString()).isEqualTo("LEAVING");
    assertThat(participants(roster(event, "?departure=DUE"))).containsExactly(mir);

    // A manual departure, replayed with the same key.
    JsonNode first = json.readTree(ok(depart(event, manual(mir), "dep-1")));
    assertThat(first.propertyNames()).containsExactly("result", "participant", "departure");
    assertThat(first.get("result").asString()).isEqualTo("DEPARTED");
    assertThat(first.get("participant").get("name").asString()).isEqualTo("미르");
    JsonNode departure = first.get("departure");
    assertThat(departure.get("status").asString()).isEqualTo("DEPARTED");
    assertThat(departure.get("method").asString()).isEqualTo("MANUAL");
    assertThat(departure.get("departedByDisplayName").asString()).isEqualTo("Departure owner");
    String departureId = departure.get("departureId").asString();
    JsonNode replay = json.readTree(ok(depart(event, manual(mir), "dep-1")));
    assertThat(replay.get("result").asString()).isEqualTo("DEPARTED");
    assertThat(replay.get("departure").get("departureId").asString()).isEqualTo(departureId);
    assertThat(audits(event)).isEqualTo(audits + 1);
    assertThat(logs(event)).isEqualTo(1);
    problem(depart(event, manual(garam), "dep-1"), 409, "CONFLICT");

    // The same person again is not an error. The QR is the arrival QR.
    String code = codes.issue(event.eventId, UUID.fromString(mir)).orElseThrow();
    JsonNode again = json.readTree(ok(depart(event, qr(code), "dep-2")));
    assertThat(again.get("result").asString()).isEqualTo("ALREADY_DEPARTED");
    assertThat(logs(event)).isEqualTo(1);

    // Anyone checked in can leave, early leaver or not; nobody who has not arrived.
    String garamCode = codes.issue(event.eventId, UUID.fromString(garam)).orElseThrow();
    JsonNode byQr = json.readTree(ok(depart(event, qr(garamCode), "dep-3")));
    assertThat(byQr.get("departure").get("method").asString()).isEqualTo("QR");
    problem(depart(event, manual(nuri), "dep-4"), 409, "INVALID_STATE_TRANSITION")
        .andExpect(jsonPath("$.reason").value("NOT_CHECKED_IN"));
    problem(depart(event, "{\"mode\":\"MANUAL\"}", "dep-5"), 400, "VALIDATION_FAILED");
    mvc.perform(
            write(post(base(event) + "/departures"), event.owner, manual(mir))
                .header("Idempotency-Key", ""))
        .andExpect(status().isBadRequest());

    summary = summary(event);
    assertThat(summary.get("departure").get("departed").asLong()).isEqualTo(2);
    assertThat(summary.get("departure").get("due").asLong()).isZero();
    assertThat(participants(roster(event, "?departure=DEPARTED")))
        .containsExactlyInAnyOrder(mir, garam);
    JsonNode gone = item(roster(event, ""), mir).get("departure");
    assertThat(gone.get("status").asString()).isEqualTo("DEPARTED");
    assertThat(gone.get("departureId").asString()).isEqualTo(departureId);
    assertThat(gone.get("method").asString()).isEqualTo("MANUAL");
    mvc.perform(get(base(event) + "/check-in-roster?departure=departed").cookie(event.owner))
        .andExpect(status().isBadRequest());

    // The arrival cannot be cancelled under a departure.
    String arrivalId = item(roster(event, ""), mir).get("checkIn").get("checkInId").asString();
    problem(cancelArrival(event, arrivalId, "arr-1"), 409, "INVALID_STATE_TRANSITION")
        .andExpect(jsonPath("$.reason").value("DEPARTED"));

    // Cancel the departure: back to due, then the arrival can go.
    JsonNode cancelled =
        json.readTree(ok(cancelDeparture(event, departureId, "dep-c1", "{\"reason\":\"잘못 누름\"}")));
    assertThat(cancelled.get("result").asString()).isEqualTo("CANCELLED");
    assertThat(cancelled.get("departure").get("cancelReason").asString()).isEqualTo("잘못 누름");
    assertThat(
            json.readTree(ok(cancelDeparture(event, departureId, "dep-c2", "{}")))
                .get("result")
                .asString())
        .isEqualTo("ALREADY_CANCELLED");
    problem(cancelDeparture(event, departureId, "dep-1", "{}"), 409, "CONFLICT");
    problem(
        cancelDeparture(event, UUID.randomUUID().toString(), "dep-c3", "{}"),
        404,
        "RESOURCE_NOT_FOUND");
    assertThat(summary(event).get("departure").get("due").asLong()).isEqualTo(1);
    assertThat(item(roster(event, ""), mir).get("departure").get("status").asString())
        .isEqualTo("DUE");
    ok(cancelArrival(event, arrivalId, "arr-2"));
    assertThat(item(roster(event, ""), mir).get("departure").isNull()).isTrue();

    // Recording again reuses the row.
    checkIn(event, mir, "e4-again");
    JsonNode back = json.readTree(ok(depart(event, manual(mir), "dep-6")));
    assertThat(back.get("departure").get("departureId").asString()).isEqualTo(departureId);
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM departures WHERE event_id = ?", Long.class, event.eventId))
        .isEqualTo(2);
    assertThat(
            jdbc.queryForList(
                "SELECT action FROM audit_logs WHERE event_id = ? AND action LIKE 'DEPARTURE_%'"
                    + " ORDER BY occurred_at",
                String.class, event.eventId))
        .containsExactly(
            "DEPARTURE_RECORDED",
            "DEPARTURE_RECORDED",
            "DEPARTURE_CANCELLED",
            "DEPARTURE_RECORDED");

    // A withdraw takes the departure with the arrival.
    String application = form.applications.get("가람");
    ok(write(post(base(event) + "/applications/" + application + "/withdraw"), event.owner, "{}"));
    assertThat(
            jdbc.queryForObject(
                "SELECT status FROM departures WHERE participant_id = ?",
                String.class,
                UUID.fromString(garam)))
        .isEqualTo("CANCELLED");
    assertThat(
            jdbc.queryForObject(
                "SELECT reason FROM departure_logs WHERE participant_id = ? ORDER BY seq DESC"
                    + " LIMIT 1",
                String.class,
                UUID.fromString(garam)))
        .isEqualTo(WithdrawnCheckIns.REASON);
  }

  /**
   * DEC-117 §7 (user decision 2026-12-10): the meal counts' 도착 drops a departed person from every
   * slot that starts at or after the departure; 예정 stays on the application. A cancel puts the
   * person back.
   */
  @Test
  void aDepartureLeavesTheLaterMealsArrivedAndACancelBringsItBack() throws Exception {
    LocalDate first = LocalDate.of(2027, 1, 22);
    Held event = openEvent("Meal owner", first);
    Form form = setupForm(event);
    String garam = form.submit("가람", 1, values("ATTENDANCE", opt("opt_full")));
    String bada = form.submit("바다", 2, values("ATTENDANCE", opt("opt_full")));
    // Day 2, 13:00 Seoul: lunch (12:00) has started, dinner (18:00) has not.
    clock.now = MovableClock.startOf(first.plusDays(1)).plus(java.time.Duration.ofHours(13));
    checkIn(event, garam);
    checkIn(event, bada);
    JsonNode before = mealCounts(event);
    assertThat(mealSlot(before, "opt_d2_lunch").get("arrived").asLong()).isEqualTo(2);
    assertThat(mealSlot(before, "opt_d2_dinner").get("arrived").asLong()).isEqualTo(2);

    String departureId =
        json.readTree(ok(depart(event, manual(garam), "meal-1")))
            .get("departure")
            .get("departureId")
            .asString();
    JsonNode after = mealCounts(event);
    // Lunch had started before the departure: 가람 ate it.
    assertThat(mealSlot(after, "opt_d2_lunch").get("arrived").asLong()).isEqualTo(2);
    JsonNode dinner = mealSlot(after, "opt_d2_dinner");
    assertThat(dinner.get("planned").asLong()).isEqualTo(2);
    assertThat(dinner.get("arrived").asLong()).isEqualTo(1);
    assertThat(dinner.get("reflected").asLong()).isEqualTo(1);
    assertThat(dinner.get("missing").asLong()).isZero();
    assertThat(mealSlot(after, "opt_d3_breakfast").get("arrived").asLong()).isEqualTo(1);
    assertThat(mealSlot(after, "opt_d3_breakfast").get("planned").asLong()).isEqualTo(2);
    // The arrival roster still reads 가람 as arrived: leaving is not "아직 안 옴".
    assertThat(summary(event).get("arrival").get("overdue").asLong()).isZero();

    ok(cancelDeparture(event, departureId, "meal-2", "{}"));
    JsonNode back = mealCounts(event);
    assertThat(mealSlot(back, "opt_d2_dinner").get("arrived").asLong()).isEqualTo(2);
    assertThat(mealSlot(back, "opt_d3_breakfast").get("arrived").asLong()).isEqualTo(2);
  }

  private JsonNode mealCounts(Held event) throws Exception {
    return json.readTree(ok(get(base(event) + "/meal-counts").cookie(event.owner)));
  }

  private static JsonNode mealSlot(JsonNode counts, String id) {
    for (JsonNode day : counts.get("days")) {
      for (JsonNode slot : day.get("slots")) {
        if (id.equals(slot.get("slotId").asString())) {
          return slot;
        }
      }
    }
    throw new AssertionError("no slot " + id);
  }

  /**
   * 데려간 사람 (#1229, DEC-133): an optional {@code pickedUpBy} on the manual and QR record, trimmed,
   * blank as none, at most 50 characters. The roster and the record return it, the history keeps it
   * on the DEPARTED row only, a cancel keeps it on the row and a new record replaces it. The audit
   * detail never holds it.
   */
  @Test
  void theDeskRecordsWhoPickedTheChildUp() throws Exception {
    Held event = openEvent("Pickup owner", LocalDate.now(ZoneId.of("Asia/Seoul")));
    Form form = setupForm(event);
    String garam = form.submit("가람", 1, values("ATTENDANCE", opt("opt_full")));
    String mir = form.submit("미르", 2, values("ATTENDANCE", opt("opt_full")));
    String dasom = form.submit("다솜", 3, values("ATTENDANCE", opt("opt_full")));
    checkIn(event, garam);
    checkIn(event, mir);
    checkIn(event, dasom);

    // Format: not a string, or over 50 characters after trimming. Nothing is recorded.
    problem(depart(event, withPickup(manual(garam), "1"), "p-x1"), 400, "VALIDATION_FAILED")
        .andExpect(jsonPath("$.errors[0].field").value("pickedUpBy"));
    problem(
            depart(event, withPickup(manual(garam), "\"" + "가".repeat(51) + "\""), "p-x2"),
            400,
            "VALIDATION_FAILED")
        .andExpect(jsonPath("$.errors[0].field").value("pickedUpBy"));
    assertThat(logs(event)).isZero();

    // Manual, trimmed; exactly 50 characters is fine for another person.
    JsonNode first =
        json.readTree(ok(depart(event, withPickup(manual(garam), "\"  엄마 \""), "p-1")));
    assertThat(first.get("departure").get("pickedUpBy").asString()).isEqualTo("엄마");
    String departureId = first.get("departure").get("departureId").asString();
    JsonNode longest =
        json.readTree(
            ok(depart(event, withPickup(manual(dasom), "\"" + "가".repeat(50) + "\""), "p-long")));
    assertThat(longest.get("departure").get("pickedUpBy").asString()).hasSize(50);

    // QR with a name; blank and null are none.
    String code = codes.issue(event.eventId, UUID.fromString(mir)).orElseThrow();
    JsonNode byQr = json.readTree(ok(depart(event, withPickup(qr(code), "\"할머니 김영희\""), "p-2")));
    assertThat(byQr.get("departure").get("method").asString()).isEqualTo("QR");
    assertThat(byQr.get("departure").get("pickedUpBy").asString()).isEqualTo("할머니 김영희");

    // The roster says it on the DEPARTED item.
    JsonNode roster = roster(event, "");
    assertThat(item(roster, garam).get("departure").get("pickedUpBy").asString()).isEqualTo("엄마");
    assertThat(item(roster, mir).get("departure").get("pickedUpBy").asString())
        .isEqualTo("할머니 김영희");

    // A repeat keeps the first record's value.
    JsonNode again = json.readTree(ok(depart(event, withPickup(manual(garam), "\"아빠\""), "p-3")));
    assertThat(again.get("result").asString()).isEqualTo("ALREADY_DEPARTED");
    assertThat(again.get("departure").get("pickedUpBy").asString()).isEqualTo("엄마");

    // Cancel keeps the row's value; a new record replaces it (none here).
    JsonNode cancelled = json.readTree(ok(cancelDeparture(event, departureId, "p-c1", "{}")));
    assertThat(cancelled.get("departure").get("status").asString()).isEqualTo("CANCELLED");
    assertThat(cancelled.get("departure").get("pickedUpBy").asString()).isEqualTo("엄마");
    JsonNode back = json.readTree(ok(depart(event, withPickup(manual(garam), "\"  \""), "p-4")));
    assertThat(back.get("departure").get("pickedUpBy").isNull()).isTrue();
    ok(cancelDeparture(event, departureId, "p-c2", "{}"));
    JsonNode third = json.readTree(ok(depart(event, withPickup(manual(garam), "null"), "p-5")));
    assertThat(third.get("departure").get("pickedUpBy").isNull()).isTrue();
    ok(cancelDeparture(event, departureId, "p-c3", "{}"));
    JsonNode fourth = json.readTree(ok(depart(event, withPickup(manual(garam), "\"아빠\""), "p-6")));
    assertThat(fourth.get("departure").get("pickedUpBy").asString()).isEqualTo("아빠");

    // The history: the value on each DEPARTED row, none on CANCELLED.
    assertThat(
            jdbc.queryForList(
                "SELECT action || ':' || coalesce(picked_up_by, '-') FROM departure_logs"
                    + " WHERE participant_id = ? ORDER BY seq",
                String.class,
                UUID.fromString(garam)))
        .containsExactly(
            "DEPARTED:엄마",
            "CANCELLED:-",
            "DEPARTED:-",
            "CANCELLED:-",
            "DEPARTED:-",
            "CANCELLED:-",
            "DEPARTED:아빠");
    // The audit trail survives the privacy cleanup, so it never holds the name.
    assertThat(
            jdbc.queryForList(
                "SELECT detail::text FROM audit_logs WHERE event_id = ? AND action LIKE"
                    + " 'DEPARTURE_%'",
                String.class, event.eventId))
        .isNotEmpty()
        .noneMatch(detail -> detail.contains("엄마") || detail.contains("김영희"));
  }

  @Test
  void outsideTheEventDaysAndWithoutThePermissionNothingIsRecorded() throws Exception {
    Held event = openEvent("Closed owner", LocalDate.now(ZoneId.of("Asia/Seoul")));
    Form form = setupForm(event);
    String garam = form.submit("가람", 1, values("ATTENDANCE", opt("opt_full")));
    checkIn(event, garam);
    jdbc.update(
        "UPDATE events SET start_date = ?, end_date = ? WHERE id = ?",
        LocalDate.now(ZoneId.of("Asia/Seoul")).plusDays(5),
        LocalDate.now(ZoneId.of("Asia/Seoul")).plusDays(7),
        event.eventId);
    problem(depart(event, manual(garam), "x-1"), 409, "INVALID_STATE_TRANSITION")
        .andExpect(jsonPath("$.reason").value("BEFORE_START_DATE"));
    jdbc.update("UPDATE events SET lifecycle_status = 'ENDED' WHERE id = ?", event.eventId);
    problem(depart(event, manual(garam), "x-2"), 409, "EVENT_ENDED");

    UUID strangerId = UUID.randomUUID();
    jdbc.update("INSERT INTO users (id, display_name) VALUES (?, ?)", strangerId, "남");
    Cookie stranger = login(strangerId);
    mvc.perform(
            write(post(base(event) + "/departures"), stranger, manual(garam))
                .header("Idempotency-Key", "x-3"))
        .andExpect(status().is4xxClientError());
    assertThat(logs(event)).isZero();
  }

  private ResultActions problem(MockHttpServletRequestBuilder request, int code, String error)
      throws Exception {
    return mvc.perform(request)
        .andExpect(status().is(code))
        .andExpect(jsonPath("$.code").value(error));
  }

  private MockHttpServletRequestBuilder depart(Held event, String body, String key) {
    return write(post(base(event) + "/departures"), event.owner, body)
        .header("Idempotency-Key", key);
  }

  private MockHttpServletRequestBuilder cancelDeparture(
      Held event, String departureId, String key, String body) {
    return write(post(base(event) + "/departures/" + departureId + "/cancel"), event.owner, body)
        .header("Idempotency-Key", key);
  }

  private MockHttpServletRequestBuilder cancelArrival(Held event, String checkInId, String key) {
    return write(post(base(event) + "/check-ins/" + checkInId + "/cancel"), event.owner, "{}")
        .header("Idempotency-Key", key);
  }

  private static String manual(String participantId) {
    return "{\"mode\":\"MANUAL\",\"participantId\":\"" + participantId + "\"}";
  }

  /** Adds {@code "pickedUpBy": <valueJson>} to a body. */
  private static String withPickup(String body, String valueJson) {
    return body.substring(0, body.length() - 1) + ",\"pickedUpBy\":" + valueJson + "}";
  }

  private static String qr(String code) {
    return "{\"mode\":\"QR\",\"code\":\"" + code + "\"}";
  }

  private static Map<String, String> range(String from, String to) {
    return values(
        "ATTENDANCE", opt("opt_partial"), "ARRIVAL_SLOT", opt(from), "DEPARTURE_SLOT", opt(to));
  }

  private int audits(Held event) {
    return jdbc.queryForObject(
        "SELECT count(*) FROM audit_logs WHERE event_id = ? AND action LIKE 'DEPARTURE_%'",
        Integer.class, event.eventId);
  }

  private int logs(Held event) {
    return jdbc.queryForObject(
        "SELECT count(*) FROM departure_logs WHERE event_id = ?", Integer.class, event.eventId);
  }

  private JsonNode summary(Held event) throws Exception {
    return json.readTree(ok(get(base(event) + "/check-ins/summary").cookie(event.owner)));
  }

  private JsonNode roster(Held event, String query) throws Exception {
    return json.readTree(ok(get(base(event) + "/check-in-roster" + query).cookie(event.owner)));
  }

  private static List<String> participants(JsonNode page) {
    List<String> out = new ArrayList<>();
    for (JsonNode item : page.get("items")) {
      out.add(item.get("participantId").asString());
    }
    return out;
  }

  private static JsonNode item(JsonNode page, String participantId) {
    for (JsonNode item : page.get("items")) {
      if (participantId.equals(item.get("participantId").asString())) {
        return item;
      }
    }
    throw new AssertionError("no item " + participantId);
  }

  private void checkIn(Held event, String participantId) throws Exception {
    checkIn(event, participantId, "e4-" + participantId);
  }

  private void checkIn(Held event, String participantId, String key) throws Exception {
    ok(
        write(post(base(event) + "/check-ins"), event.owner, manual(participantId))
            .header("Idempotency-Key", key));
  }

  private static String base(Held event) {
    return "/api/v1/operator/events/" + event.eventId;
  }

  // ---- form and submit ----

  private final class Form {
    final Held event;
    final String formId;
    final Map<String, String> fieldIds = new LinkedHashMap<>();
    final Map<String, String> applications = new LinkedHashMap<>();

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

    /**
     * Submits and returns the participant id. {@code values} maps a preset key to its value JSON.
     */
    String submit(String name, int number, Map<String, String> values) throws Exception {
      String body =
          created(
              post("/api/v1/public/events/" + event.eventId + "/forms/" + formId + "/applications")
                  .cookie(csrf())
                  .header(CSRF_HEADER, CSRF)
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(body(name, number, values)));
      JsonNode submitted = json.readTree(body);
      applications.put(name, submitted.get("applicationId").asString());
      return submitted.get("participantId").asString();
    }

    /** The same phone and number again: an edit (A4). Returns the new application id. */
    String resubmit(String name, int number, Map<String, String> values) throws Exception {
      String body =
          ok(
              post("/api/v1/public/events/" + event.eventId + "/forms/" + formId + "/applications")
                  .cookie(csrf())
                  .header(CSRF_HEADER, CSRF)
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(body(name, number, values)));
      String id = json.readTree(body).get("applicationId").asString();
      applications.put(name, id);
      return id;
    }

    String body(String name, int number, Map<String, String> values) {
      List<String> answers = new ArrayList<>();
      answers.add(text("NAME", name));
      answers.add(text("PHONE", "010-5555-000" + number));
      answers.add(text("COHORT", "94"));
      values.forEach(
          (key, value) ->
              answers.add("{\"fieldId\":\"" + fieldIds.get(key) + "\",\"value\":" + value + "}"));
      if (fieldIds.containsKey("GENDER")) {
        answers.add(
            "{\"fieldId\":\"" + fieldIds.get("GENDER") + "\",\"value\":" + opt("opt_female") + "}");
      }
      if (fieldIds.containsKey("CONSENT")) {
        answers.add("{\"fieldId\":\"" + fieldIds.get("CONSENT") + "\",\"value\":{\"value\":true}}");
      }
      return "{\"birthDate\":\"20050315\",\"answers\":[" + String.join(",", answers) + "]}";
    }

    void dropAnswer(String name, String key) {
      int deleted =
          jdbc.update(
              "DELETE FROM answers WHERE application_id = ? AND field_id = ?",
              UUID.fromString(applications.get(name)),
              UUID.fromString(fieldIds.get(key)));
      assertThat(deleted).isEqualTo(1);
    }

    private String text(String key, String value) {
      return "{\"fieldId\":\"" + fieldIds.get(key) + "\",\"text\":\"" + value + "\"}";
    }
  }

  private Form setupForm(Held event) throws Exception {
    String setup = setup("RANGE");
    String formId =
        json.readTree(created(write(post(forms(event)), event.owner, "{}")))
            .get("formId")
            .asString();
    ok(write(put(forms(event) + "/" + formId + "/setup"), event.owner, setup));
    return open(event, formId);
  }

  private Form open(Held event, String formId) throws Exception {
    String path = forms(event) + "/" + formId;
    ok(write(patch(path), event.owner, "{\"acceptingApplications\":true}"));
    // These cases check people in, which needs an ACTIVE event; opening no longer starts it
    // (DEC-111), so the event is put where the old activate left it.
    jdbc.update(
        "UPDATE events SET lifecycle_status = 'ACTIVE', lifecycle_version = 1 WHERE id = ?",
        event.eventId);
    return new Form(event, formId, json.readTree(ok(get(path).cookie(event.owner))));
  }

  /**
   * Gender on, no transport, partial and worship-only on. {@code mode} is RANGE, SLOTS, or null to
   * leave the key out.
   */
  private static String setup(String mode) {
    return setup(mode, null);
  }

  /** As {@link #setup(String)} with {@code attendance.noLodging}; null leaves the key out. */
  private static String setup(String mode, Boolean noLodging) {
    return "{\"gender\":true,\"middleGroup\":false,\"cell\":false,"
        + "\"attendance\":{\"partial\":true,\"worshipOnly\":true"
        + (mode == null ? "" : ",\"mode\":\"" + mode + "\"")
        + (noLodging == null ? "" : ",\"noLodging\":" + noLodging)
        + "},\"schedule\":"
        + SCHEDULE
        + ",\"transport\":{\"groupBus\":false,\"worshipShuttle\":false,\"car\":false,"
        + "\"publicTransit\":false,\"support\":false}}";
  }

  /** Preset key and value JSON pairs, in order. */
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

  // ---- fixtures ----

  private void period(Held event, int year) {
    period(event, LocalDate.of(year, 1, 22));
  }

  private void period(Held event, LocalDate start) {
    jdbc.update(
        "UPDATE events SET start_date = ?, end_date = ? WHERE id = ?",
        start,
        start.plusDays(2),
        event.eventId);
  }

  private static String forms(Held event) {
    return "/api/v1/operator/events/" + event.eventId + "/forms";
  }

  private static MockHttpServletRequestBuilder write(
      MockHttpServletRequestBuilder request, Cookie session, String body) {
    return request
        .cookie(session, csrf())
        .header(CSRF_HEADER, CSRF)
        .contentType(MediaType.APPLICATION_JSON)
        .content(body);
  }

  private String created(MockHttpServletRequestBuilder request) throws Exception {
    return mvc.perform(request)
        .andExpect(status().isCreated())
        .andReturn()
        .getResponse()
        .getContentAsString();
  }

  private String ok(MockHttpServletRequestBuilder request) throws Exception {
    return mvc.perform(request)
        .andExpect(status().isOk())
        .andReturn()
        .getResponse()
        .getContentAsString();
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

  private Held openEvent(String memberName, int year) throws Exception {
    return openEvent(memberName, LocalDate.of(year, 1, 22));
  }

  private Held openEvent(String memberName, LocalDate start) throws Exception {
    UUID spaceId = UUID.randomUUID();
    jdbc.update("INSERT INTO spaces (id, name) VALUES (?, ?)", spaceId, "Home " + memberName);
    UUID memberId = UUID.randomUUID();
    jdbc.update("INSERT INTO users (id, display_name) VALUES (?, ?)", memberId, memberName);
    jdbc.update(
        "INSERT INTO members (space_id, user_id, role) VALUES (?, ?, 'OWNER')", spaceId, memberId);
    Cookie owner = login(memberId);
    String created =
        created(
            write(
                post("/api/v1/operator/spaces/" + spaceId + "/events"),
                owner,
                "{\"name\":\"겨울 수련회\"}"));
    Held held =
        new Held(spaceId, UUID.fromString(json.readTree(created).get("eventId").asString()), owner);
    period(held, start);
    return held;
  }

  private record Held(UUID spaceId, UUID eventId, Cookie owner) {}
}
