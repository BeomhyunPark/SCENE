package app.scene.event.attendancecheck;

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
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** 참석 확인 (DEC-180). Each test names the 시험 조건 of api.md "참석 확인" it covers. */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class AttendanceCheckHttpIT {

  private static final String OPERATOR_COOKIE = "SCENE_SESSION";
  private static final String CSRF_COOKIE = "XSRF-TOKEN";
  private static final String CSRF_HEADER = "X-XSRF-TOKEN";
  private static final String CSRF = "csrf-token";
  private static final String MINE = "/api/v1/participant/attendance-check";
  private static final String APPLICATION = "/api/v1/participant/application";
  private static final String INBOX = "/api/v1/participant/notifications";
  private static final String SAME = "{\"changed\":false}";
  private static final String CHANGED = "{\"changed\":true}";
  private static final LocalDate TODAY = LocalDate.now(ZoneId.of("Asia/Seoul"));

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

  /** 시험 조건 1: starting asks and tells seated people once; moving the last day tells nobody. */
  @Test
  void startAsksEveryoneSeatedOnce() throws Exception {
    World w = world();
    Person kim = w.participant("김하늘", "010-1111-2222");
    Person waiting = w.participant("이바다", "010-3333-4444");
    jdbc.update(
        "UPDATE applications SET status = 'WAITING' WHERE id = ?",
        w.applications.get(waiting.id()));

    JsonNode before = read(checkPath(w), w.owner);
    assertThat(before.get("closesOn").isNull()).isTrue();
    assertThat(before.get("states").size()).isZero();
    assertThat(read(MINE, kim.session()).get("state").isNull()).isTrue();

    JsonNode started = start(w, 6);
    assertThat(started.get("closesOn").asString()).isEqualTo(TODAY.plusDays(6).toString());
    assertThat(started.get("states").propertyNames()).containsExactly(kim.id().toString());
    assertThat(state(w, kim)).isEqualTo("NONE");
    assertThat(told(kim)).isEqualTo(1);
    assertThat(told(waiting)).isZero();
    JsonNode item = read(INBOX, kim.session()).get("items").get(0);
    assertThat(item.get("kind").asString()).isEqualTo("ATTENDANCE_CHECK");
    assertThat(item.get("body").asString()).endsWith("까지 확인해 주세요.");
    assertThat(read(MINE, kim.session()).get("state").asString()).isEqualTo("NONE");
    assertThat(read(MINE, waiting.session()).get("state").isNull()).isTrue();

    // Someone who applies after the start has just told us; they are not asked.
    Person late = w.participant("박새벽", "010-5555-6666");
    assertThat(read(MINE, late.session()).get("state").isNull()).isTrue();

    assertThat(start(w, 7).get("closesOn").asString()).isEqualTo(TODAY.plusDays(7).toString());
    assertThat(told(kim)).isEqualTo(1);
    assertThat(auditCount(w, "ATTENDANCE_CHECK_STARTED")).isEqualTo(1);
    assertThat(auditCount(w, "ATTENDANCE_CHECK_CLOSES_ON_CHANGED")).isEqualTo(1);
  }

  /** 시험 조건 2: the answer, and an edit after it. */
  @Test
  void answersAndEditsMakeTheState() throws Exception {
    World w = world();
    Person same = w.participant("김하늘", "010-1111-2222");
    Person edits = w.participant("이바다", "010-3333-4444");
    Person byOperator = w.participant("박새벽", "010-5555-6666");
    Person silent = w.participant("최노을", "010-7777-8888");
    start(w, 6);

    assertThat(answer(same, SAME)).isEqualTo("SAME");
    assertThat(answer(edits, CHANGED)).isEqualTo("CHANGING");
    assertThat(answer(edits, SAME)).isEqualTo("SAME");
    // Editing without pressing counts as an answer.
    revise(w, edits, "PARTICIPANT");
    assertThat(state(w, edits)).isEqualTo("EDITED");
    assertThat(read(MINE, edits.session()).get("state").asString()).isEqualTo("EDITED");

    // An operator's edit answers for someone who said 변경 있음, never for someone silent.
    answer(byOperator, CHANGED);
    revise(w, byOperator, "OPERATOR");
    revise(w, silent, "OPERATOR");
    assertThat(state(w, byOperator)).isEqualTo("EDITED");
    assertThat(state(w, silent)).isEqualTo("NONE");
    assertThat(state(w, same)).isEqualTo("SAME");

    problem(write(put(MINE), same.session(), "{\"changed\":\"no\"}"), 400, "VALIDATION_FAILED");
    mvc.perform(
            put(MINE).cookie(same.session()).contentType(MediaType.APPLICATION_JSON).content(SAME))
        .andExpect(status().isForbidden());
  }

  /** 시험 조건 3: only people with no answer are told again. */
  @Test
  void remindTellsOnlyTheSilent() throws Exception {
    World w = world();
    Person kim = w.participant("김하늘", "010-1111-2222");
    Person lee = w.participant("이바다", "010-3333-4444");
    problem(write(post(checkPath(w) + "/remind"), w.owner, null), 404, "RESOURCE_NOT_FOUND");
    start(w, 6);
    answer(kim, CHANGED);
    jdbc.update("UPDATE notifications SET read_at = now() WHERE event_id = ?", w.eventId);
    mvc.perform(write(post(checkPath(w) + "/remind"), w.owner, null))
        .andExpect(status().isNoContent());
    assertThat(told(kim)).isEqualTo(1);
    assertThat(told(lee)).isEqualTo(2);

    close(w);
    problem(write(post(checkPath(w) + "/remind"), w.owner, null), 409, "EDITS_CLOSED");
  }

  /** 시험 조건 4: the application opens until the last day while 신청 수정 받기 is off, then not. */
  @Test
  void applicationIsOpenUntilTheLastDay() throws Exception {
    World w = world();
    Person kim = w.participant("김하늘", "010-1111-2222");
    Person lee = w.participant("이바다", "010-3333-4444");
    String withdraw = APPLICATION + "/withdraw";
    assertThat(read(APPLICATION, kim.session()).get("acceptingEdits").asBoolean()).isFalse();
    problem(write(post(withdraw), kim.session(), "{}"), 409, "EDITS_CLOSED");

    start(w, 0);
    assertThat(read(APPLICATION, kim.session()).get("acceptingEdits").asBoolean()).isTrue();
    mvc.perform(write(post(withdraw), kim.session(), "{}")).andExpect(status().is2xxSuccessful());
    assertThat(read(checkPath(w), w.owner).get("states").propertyNames())
        .containsExactly(lee.id().toString());

    close(w);
    assertThat(read(APPLICATION, lee.session()).get("acceptingEdits").asBoolean()).isFalse();
    assertThat(read(MINE, lee.session()).get("state").isNull()).isTrue();
    problem(write(put(MINE), lee.session(), SAME), 409, "EDITS_CLOSED");
    problem(write(post(withdraw), lee.session(), "{}"), 409, "EDITS_CLOSED");
  }

  /** 시험 조건 5: the last day is from today to the day before the event; who may start it. */
  @Test
  void startIsChecked() throws Exception {
    World w = world();
    for (String body :
        new String[] {
          "{}", "{\"closesOn\":\"내일\"}", closesOn(TODAY.minusDays(1)), closesOn(TODAY.plusDays(10))
        }) {
      problem(write(put(checkPath(w)), w.owner, body), 400, "VALIDATION_FAILED")
          .andExpect(jsonPath("$.errors[0].field").value("closesOn"));
    }
    Cookie staff = login(w.operator("Staff", "STAFF"));
    problem(get(checkPath(w)).cookie(staff), 403, "FORBIDDEN");
    problem(write(put(checkPath(w)), staff, closesOn(TODAY)), 403, "FORBIDDEN");
    problem(write(post(checkPath(w) + "/remind"), staff, null), 403, "FORBIDDEN");
    lifecycle(w.eventId, "ENDED");
    problem(write(put(checkPath(w)), w.owner, closesOn(TODAY)), 409, "EDITS_CLOSED");
    lifecycle(w.eventId, "ARCHIVED");
    problem(write(put(checkPath(w)), w.owner, closesOn(TODAY)), 409, "EVENT_ARCHIVED");
  }

  /** 시험 조건 6: deleting the person takes their answer. */
  @Test
  void deletingThePersonTakesTheirAnswer() throws Exception {
    World w = world();
    Person kim = w.participant("김하늘", "010-1111-2222");
    start(w, 6);
    answer(kim, SAME);
    mvc.perform(write(post(eventPath(w) + "/participants/" + kim.id() + "/delete"), w.owner, null))
        .andExpect(status().is2xxSuccessful());
    assertThat(count("SELECT count(*) FROM attendance_check_answers WHERE event_id = ?", w.eventId))
        .isZero();
  }

  // ---- helpers ----

  private JsonNode start(World w, int days) throws Exception {
    return json.readTree(ok(write(put(checkPath(w)), w.owner, closesOn(TODAY.plusDays(days)))));
  }

  private static String closesOn(LocalDate day) {
    return "{\"closesOn\":\"" + day + "\"}";
  }

  /** The last day was yesterday. */
  private void close(World w) {
    jdbc.update(
        "UPDATE event_attendance_checks SET closes_on = ? WHERE event_id = ?",
        TODAY.minusDays(1),
        w.eventId);
  }

  private String answer(Person person, String body) throws Exception {
    return json.readTree(ok(write(put(MINE), person.session(), body))).get("state").asString();
  }

  private String state(World w, Person person) throws Exception {
    return read(checkPath(w), w.owner).get("states").get(person.id().toString()).asString();
  }

  private int told(Person person) {
    return count(
        "SELECT count(*) FROM notifications WHERE recipient_participant_id = ?"
            + " AND kind = 'ATTENDANCE_CHECK'",
        person.id());
  }

  /** The next revision of a person's application, as {@code ApplicationRevisions} stores it. */
  private void revise(World w, Person person, String by) {
    UUID previous = w.applications.get(person.id());
    UUID next = UUID.randomUUID();
    jdbc.update("UPDATE applications SET status = 'SUPERSEDED' WHERE id = ?", previous);
    jdbc.update(
        """
        INSERT INTO applications (
          id, space_id, event_id, form_id, participant_id, status, submitted_at, revision,
          previous_application_id, revised_by, revised_by_user_id)
        VALUES (?, ?, ?, ?, ?, 'SUBMITTED', now(), 2, ?, ?, ?)
        """,
        next,
        w.spaceId,
        w.eventId,
        w.formId,
        person.id(),
        previous,
        by,
        "OPERATOR".equals(by) ? w.ownerId : null);
    w.applications.put(person.id(), next);
  }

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

  private static String checkPath(World w) {
    return eventPath(w) + "/attendance-check";
  }

  private record Person(UUID id, Cookie session) {}

  /** A space with a DRAFT 3-day event created by its owner, starting in 10 days, and its form. */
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
    jdbc.update(
        "UPDATE events SET start_date = ?, end_date = ? WHERE id = ?",
        TODAY.plusDays(10),
        TODAY.plusDays(12),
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
    jdbc.update("UPDATE forms SET accepting_edits = false WHERE id = ?", formId);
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
