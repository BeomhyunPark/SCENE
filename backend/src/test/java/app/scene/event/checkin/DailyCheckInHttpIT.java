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
 * 날마다 도착·귀가 (#1305): a daily event takes one arrival and one departure per person on each event day
 * on the same current rows, keeps every day in the history, and counts today only. A whole-event
 * event (the default, 수련회) keeps its one arrival for the whole event.
 */
@SpringBootTest
@Import({PostgresTestcontainer.class, MovableClock.Config.class})
class DailyCheckInHttpIT {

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

  private static final LocalDate DAY_1 = LocalDate.of(2027, 7, 20);

  @Test
  void aDailyEventTakesAnArrivalAndADepartureOnEachDay() throws Exception {
    Held event = openEvent("Daily owner", DAY_1);
    daily(event, true);
    Form form = setupForm(event);
    clock.travelTo(morningOf(DAY_1));
    String garam = form.submit("가람", 1, values("ATTENDANCE", opt("opt_full")));
    String mir = form.submit("미르", 2, values("ATTENDANCE", opt("opt_full")));

    // Day 1: arrive in the morning, go home in the afternoon with 엄마.
    JsonNode first = json.readTree(ok(arrive(event, manual(garam), "d1-a")));
    assertThat(first.get("result").asString()).isEqualTo("CHECKED_IN");
    String checkInId = first.get("checkIn").get("checkInId").asString();
    JsonNode summary = summary(event);
    assertThat(summary.get("day").asString()).isEqualTo("2027-07-20");
    assertThat(summary.get("checkedIn").asLong()).isEqualTo(1);
    // Everyone who came today goes home today.
    assertThat(summary.get("departure").get("due").asLong()).isEqualTo(1);
    assertThat(item(roster(event, ""), garam).get("departure").get("status").asString())
        .isEqualTo("DUE");
    JsonNode left = json.readTree(ok(depart(event, withPickup(manual(garam), "\"엄마\""), "d1-d")));
    assertThat(left.get("result").asString()).isEqualTo("DEPARTED");
    String departureId = left.get("departure").get("departureId").asString();
    summary = summary(event);
    assertThat(summary.get("departure").get("departed").asLong()).isEqualTo(1);
    assertThat(summary.get("departure").get("due").asLong()).isZero();

    // Day 2: nobody is here yet; yesterday's records are not today's.
    clock.travelTo(morningOf(DAY_1.plusDays(1)));
    summary = summary(event);
    assertThat(summary.get("day").asString()).isEqualTo("2027-07-21");
    assertThat(summary.get("checkedIn").asLong()).isZero();
    assertThat(summary.get("notCheckedIn").asLong()).isEqualTo(2);
    assertThat(summary.get("departure").get("departed").asLong()).isZero();
    JsonNode yesterday = item(roster(event, ""), garam);
    assertThat(yesterday.get("checkIn").isNull()).isTrue();
    assertThat(yesterday.get("departure").isNull()).isTrue();
    assertThat(participants(roster(event, "?checkedIn=false")))
        .containsExactlyInAnyOrder(garam, mir);
    // Yesterday's arrival and departure stay in yesterday's history.
    problem(cancelArrival(event, checkInId, "d2-c"), 409, "INVALID_STATE_TRANSITION")
        .andExpect(jsonPath("$.reason").value("OTHER_DAY"));
    problem(cancelDeparture(event, departureId, "d2-dc", "{}"), 409, "INVALID_STATE_TRANSITION")
        .andExpect(jsonPath("$.reason").value("OTHER_DAY"));
    // Not arrived today, so not leaving either.
    problem(depart(event, manual(garam), "d2-d0"), 409, "INVALID_STATE_TRANSITION")
        .andExpect(jsonPath("$.reason").value("NOT_CHECKED_IN"));

    // Today's arrival and departure reuse the same rows.
    JsonNode again = json.readTree(ok(arrive(event, manual(garam), "d2-a")));
    assertThat(again.get("result").asString()).isEqualTo("CHECKED_IN");
    assertThat(again.get("checkIn").get("checkInId").asString()).isEqualTo(checkInId);
    assertThat(json.readTree(ok(arrive(event, manual(garam), "d2-a2"))).get("result").asString())
        .isEqualTo("ALREADY_CHECKED_IN");
    ok(arrive(event, manual(mir), "d2-m"));
    summary = summary(event);
    assertThat(summary.get("checkedIn").asLong()).isEqualTo(2);
    assertThat(summary.get("departure").get("due").asLong()).isEqualTo(2);
    JsonNode leftAgain =
        json.readTree(ok(depart(event, withPickup(manual(garam), "\"할머니\""), "d2-d")));
    assertThat(leftAgain.get("result").asString()).isEqualTo("DEPARTED");
    assertThat(leftAgain.get("departure").get("departureId").asString()).isEqualTo(departureId);
    assertThat(leftAgain.get("departure").get("pickedUpBy").asString()).isEqualTo("할머니");
    // Today's departure can be cancelled, then today's arrival.
    ok(cancelDeparture(event, departureId, "d2-dc2", "{}"));
    ok(cancelArrival(event, checkInId, "d2-c2"));
    ok(arrive(event, manual(garam), "d2-a3"));
    ok(depart(event, manual(garam), "d2-d2"));

    // Every day stays in the history: 3 arrivals and a cancel, 3 departures and a cancel.
    assertThat(count("checkin_logs", event, garam)).isEqualTo(4);
    assertThat(count("departure_logs", event, garam)).isEqualTo(4);
    assertThat(count("checkins", event, garam)).isEqualTo(1);
    assertThat(count("departures", event, garam)).isEqualTo(1);
    JsonNode history =
        json.readTree(
            ok(get(base(event) + "/check-in-logs?participantId=" + garam).cookie(event.owner)));
    assertThat(history.get("items").size()).isEqualTo(4);

    // Day 3: back to nobody here.
    clock.travelTo(morningOf(DAY_1.plusDays(2)));
    assertThat(summary(event).get("checkedIn").asLong()).isZero();
    assertThat(summary(event).get("day").asString()).isEqualTo("2027-07-22");
    // 결과 보고서 (DEC-183) counts each person once, whichever day they came.
    JsonNode report = json.readTree(ok(get(base(event) + "/report").cookie(event.owner)));
    assertThat(report.get("applied").asLong()).isEqualTo(2);
    assertThat(report.get("attended").asLong()).isEqualTo(2);

    // Turned off, the event counts the latest record of each person again, as a 수련회 does.
    daily(event, false);
    summary = summary(event);
    assertThat(summary.get("day").isNull()).isTrue();
    assertThat(summary.get("checkedIn").asLong()).isEqualTo(2);
  }

  @Test
  void aWholeEventEventKeepsOneArrivalForTheEvent() throws Exception {
    Held event = openEvent("Once owner", DAY_1);
    JsonNode detail = json.readTree(ok(get(base(event)).cookie(event.owner)));
    assertThat(detail.get("checkInDaily").asBoolean()).isFalse();
    Form form = setupForm(event);
    clock.travelTo(morningOf(DAY_1));
    String garam = form.submit("가람", 1, values("ATTENDANCE", opt("opt_full")));
    ok(arrive(event, manual(garam), "o1-a"));
    assertThat(summary(event).get("day").isNull()).isTrue();

    clock.travelTo(morningOf(DAY_1.plusDays(1)));
    JsonNode summary = summary(event);
    assertThat(summary.get("checkedIn").asLong()).isEqualTo(1);
    assertThat(item(roster(event, ""), garam).get("checkIn").get("status").asString())
        .isEqualTo("CHECKED_IN");
    assertThat(json.readTree(ok(arrive(event, manual(garam), "o2-a"))).get("result").asString())
        .isEqualTo("ALREADY_CHECKED_IN");
    assertThat(count("checkin_logs", event, garam)).isEqualTo(1);
  }

  @Test
  void createAndPatchCarryTheDailySwitch() throws Exception {
    Held event = openEvent("Switch owner", DAY_1);
    String spaces = "/api/v1/operator/spaces/" + event.spaceId + "/events";
    JsonNode created =
        json.readTree(
            created(
                write(
                    post(spaces),
                    event.owner,
                    "{\"name\":\"여름 성경학교\",\"eventType\":\"BIBLE_SCHOOL\","
                        + "\"checkInDaily\":true}")));
    assertThat(created.get("checkInDaily").asBoolean()).isTrue();
    mvc.perform(write(post(spaces), event.owner, "{\"name\":\"x\",\"checkInDaily\":\"yes\"}"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors[0].field").value("checkInDaily"));
    String path = "/api/v1/operator/events/" + created.get("eventId").asString();
    JsonNode patched =
        json.readTree(ok(write(patch(path), event.owner, "{\"checkInDaily\":false}")));
    assertThat(patched.get("checkInDaily").asBoolean()).isFalse();
    assertThat(patched.get("name").asString()).isEqualTo("여름 성경학교");
    mvc.perform(write(patch(path), event.owner, "{\"checkInDaily\":1}"))
        .andExpect(status().isBadRequest());
  }

  private void daily(Held event, boolean on) throws Exception {
    JsonNode body =
        json.readTree(ok(write(patch(base(event)), event.owner, "{\"checkInDaily\":" + on + "}")));
    assertThat(body.get("checkInDaily").asBoolean()).isEqualTo(on);
  }

  private static java.time.Instant morningOf(LocalDate day) {
    return MovableClock.startOf(day).plus(java.time.Duration.ofHours(9));
  }

  private int count(String table, Held event, String participantId) {
    return jdbc.queryForObject(
        "SELECT count(*) FROM " + table + " WHERE event_id = ? AND participant_id = ?",
        Integer.class,
        event.eventId,
        UUID.fromString(participantId));
  }

  private MockHttpServletRequestBuilder arrive(Held event, String body, String key) {
    return write(post(base(event) + "/check-ins"), event.owner, body)
        .header("Idempotency-Key", key);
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
