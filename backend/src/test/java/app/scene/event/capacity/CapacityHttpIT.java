package app.scene.event.capacity;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.common.web.RequestIdFilter;
import app.scene.support.ParticipantSessions;
import app.scene.support.PostgresTestcontainer;
import jakarta.servlet.http.Cookie;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicInteger;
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
 * 정원과 대기 (#1425, DEC-158). Every event here runs 2060-03-01 to 03-03 with an open form of the two
 * always-on questions (이름, 전화).
 */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class CapacityHttpIT {

  private static final String OPERATOR_COOKIE = "SCENE_SESSION";
  private static final String CSRF_COOKIE = "XSRF-TOKEN";
  private static final String CSRF_HEADER = "X-XSRF-TOKEN";
  private static final String CSRF = "csrf-token";
  private static final AtomicInteger ADDRESS = new AtomicInteger(1);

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

  /** No seats: everyone is seated, the form says nothing, and nothing waits (2월 수련회). */
  @Test
  void withoutSeatsEveryoneIsSeatedAsBefore() throws Exception {
    World w = world();
    JsonNode state = state(w);
    assertThat(state.get("settings").isNull()).isTrue();
    assertThat(publicForm(w).get("admission").isNull()).isTrue();
    for (int i = 0; i < 3; i++) {
      JsonNode submitted = submit(w, "사람" + i, "010-1000-000" + i);
      assertThat(submitted.get("seat").isNull()).isTrue();
    }
    assertThat(statusCount(w, "SUBMITTED")).isEqualTo(3);
    assertThat(statusCount(w, "WAITING")).isZero();
    JsonNode table = table(w);
    assertThat(table.get("rows")).hasSize(3);
    assertThat(table.get("waiting")).isEmpty();
  }

  /** 먼저 온 순서: seats in order, the rest wait in line, a withdraw seats the first in line. */
  @Test
  void firstComeSeatsInOrderAndMovesTheLine() throws Exception {
    World w = world();
    save(w, 2, "FIRST_COME", 0);
    submit(w, "가", "010-2000-0001");
    submit(w, "나", "010-2000-0002");
    assertThat(publicForm(w).get("admission").asString()).isEqualTo("WAIT");
    JsonNode third = submit(w, "다", "010-2000-0003");
    assertThat(third.get("seat").get("status").asString()).isEqualTo("WAITING");
    assertThat(third.get("seat").get("position").asInt()).isEqualTo(1);
    JsonNode fourth = submit(w, "라", "010-2000-0004");
    assertThat(fourth.get("seat").get("position").asInt()).isEqualTo(2);

    // The waiting stay out of the table rows and every count that reads SUBMITTED.
    JsonNode table = table(w);
    assertThat(table.get("rows")).hasSize(2);
    assertThat(table.get("waiting")).hasSize(2);
    assertThat(table.get("waiting").get(0).get("name").asString()).isEqualTo("다");
    assertThat(table.get("waiting").get(0).get("position").asInt()).isEqualTo(1);
    JsonNode state = state(w);
    assertThat(state.get("confirmed").asInt()).isEqualTo(2);
    assertThat(state.get("waiting").asInt()).isEqualTo(2);

    // A waiting person signs in and sees their place, not a seat.
    UUID waitingId = UUID.fromString(third.get("participantId").asString());
    Cookie session = ParticipantSessions.open(jdbc, w.spaceId, w.eventId, waitingId);
    JsonNode home = participantHome(session);
    assertThat(home.get("participant").get("applicationStatus").asString()).isEqualTo("WAITING");
    assertThat(home.get("seats").get(waitingId.toString()).get("position").asInt()).isEqualTo(1);

    // A seated person is withdrawn: 다 takes the seat and is told.
    UUID firstApplication = applicationOf(w, "가");
    ok(
        write(
            post(eventPath(w) + "/applications/" + firstApplication + "/withdraw"), w.owner, "{}"));
    assertThat(statusOf(w, "다")).isEqualTo("SUBMITTED");
    assertThat(statusOf(w, "라")).isEqualTo("WAITING");
    assertThat(
            count(
                "SELECT count(*) FROM notifications WHERE event_id = ? AND kind = 'SEAT_CONFIRMED'"
                    + " AND recipient_participant_id = ?",
                w.eventId,
                waitingId))
        .isEqualTo(1);
    JsonNode after = participantHome(session);
    assertThat(after.get("participant").get("applicationStatus").asString()).isEqualTo("SUBMITTED");
    assertThat(after.get("seats").isEmpty()).isTrue();
    // 라 is first in line now.
    assertThat(table(w).get("waiting").get(0).get("position").asInt()).isEqualTo(1);
  }

  /** A waiting person edits and withdraws like anyone; the edit keeps them waiting. */
  @Test
  void waitingPersonEditsAndWithdraws() throws Exception {
    World w = world();
    save(w, 1, "FIRST_COME", 0);
    submit(w, "가", "010-3000-0001");
    JsonNode waiting = submit(w, "나", "010-3000-0002");
    UUID id = UUID.fromString(waiting.get("participantId").asString());
    Cookie session = ParticipantSessions.open(jdbc, w.spaceId, w.eventId, id);
    ok(
        participantWrite(
            put("/api/v1/participant/application"),
            session,
            "{\"expectedRevision\":1,\"answers\":["
                + answer(w.nameId, "나나")
                + ","
                + answer(w.phoneId, "010-3000-0002")
                + "]}"));
    assertThat(statusOf(w, "나나")).isEqualTo("WAITING");
    mvc.perform(participantWrite(post("/api/v1/participant/application/withdraw"), session, "{}"))
        .andExpect(status().isNoContent());
    assertThat(statusOf(w, "나나")).isEqualTo("WITHDRAWN");
    assertThat(statusOf(w, "가")).isEqualTo("SUBMITTED");
    assertThat(table(w).get("waiting")).isEmpty();
  }

  /** 추첨: everyone waits with no place; one draw; families stay together; who and when kept. */
  @Test
  void lotteryDrawsOnceAndKeepsFamiliesTogether() throws Exception {
    World w = world();
    save(w, 3, "LOTTERY", 0);
    assertThat(publicForm(w).get("admission").asString()).isEqualTo("LOTTERY");
    JsonNode first = submit(w, "형", "010-4000-0001");
    assertThat(first.get("seat").get("position").isNull()).isTrue();
    assertThat(first.get("seat").get("beforeDraw").asBoolean()).isTrue();
    submit(w, "동생", "010-4000-0001"); // the same phone: one family
    submit(w, "가", "010-4000-0002");
    submit(w, "나", "010-4000-0003");
    submit(w, "다", "010-4000-0004");
    assertThat(statusCount(w, "SUBMITTED")).isZero();
    assertThat(table(w).get("waiting").get(0).get("family").asInt()).isEqualTo(2);

    // 미리 확정 before the draw takes one seat out of the three.
    UUID ga = participantOf(w, "가");
    ok(write(post(capacityPath(w) + "/participants/" + ga + "/confirm"), w.owner, null));
    assertThat(statusOf(w, "가")).isEqualTo("SUBMITTED");

    JsonNode drawn = json.readTree(ok(write(post(capacityPath(w) + "/draw"), w.owner, null)));
    assertThat(drawn.get("confirmed").asInt()).isEqualTo(3);
    assertThat(drawn.get("settings").get("draw").get("drawnBy").asString()).isEqualTo("Owner");
    assertThat(drawn.get("settings").get("draw").get("drawnAt").isNull()).isFalse();
    assertThat(statusOf(w, "형")).isEqualTo(statusOf(w, "동생"));
    assertThat(auditCount(w, "CAPACITY_DRAWN")).isEqualTo(1);

    // Everyone left has a place in line, 1 first.
    List<Integer> positions = new ArrayList<>();
    table(w).get("waiting").forEach(row -> positions.add(row.get("position").asInt()));
    assertThat(positions).isNotEmpty();
    assertThat(positions.get(0)).isEqualTo(1);

    problem(write(post(capacityPath(w) + "/draw"), w.owner, null), 409, "INVALID_STATE_TRANSITION")
        .andExpect(jsonPath("$.reason").value("ALREADY_DRAWN"));
    assertThat(publicForm(w).get("admission").asString()).isEqualTo("WAIT");
  }

  /** 직접 고르기: everyone waits until an operator confirms; taking the seats away seats all. */
  @Test
  void manualWaitsUntilConfirmedAndRemoveSeatsEveryone() throws Exception {
    World w = world();
    JsonNode saved = save(w, 10, "MANUAL", 0);
    assertThat(saved.get("settings").get("version").asInt()).isEqualTo(1);
    submit(w, "가", "010-5000-0001");
    submit(w, "나", "010-5000-0002");
    JsonNode home =
        participantHome(
            ParticipantSessions.open(jdbc, w.spaceId, w.eventId, participantOf(w, "나")));
    JsonNode seat = home.get("seats").get(participantOf(w, "나").toString());
    assertThat(seat.get("method").asString()).isEqualTo("MANUAL");
    assertThat(seat.get("position").isNull()).isTrue();

    ok(
        write(
            post(capacityPath(w) + "/participants/" + participantOf(w, "가") + "/confirm"),
            w.owner,
            null));
    assertThat(statusOf(w, "가")).isEqualTo("SUBMITTED");
    assertThat(statusOf(w, "나")).isEqualTo("WAITING");

    problem(
        write(delete(capacityPath(w)).param("expectedVersion", "0"), w.owner, null),
        409,
        "CONCURRENT_MODIFICATION");
    JsonNode removed =
        json.readTree(
            ok(write(delete(capacityPath(w)).param("expectedVersion", "1"), w.owner, null)));
    assertThat(removed.get("settings").isNull()).isTrue();
    assertThat(statusOf(w, "나")).isEqualTo("SUBMITTED");
    assertThat(publicForm(w).get("admission").isNull()).isTrue();
  }

  /** Two people at once for the last seat: one seat, one in line. */
  @Test
  void lastSeatGoesToOneOfTwoAtOnce() throws Exception {
    World w = world();
    save(w, 1, "FIRST_COME", 0);
    ExecutorService pool = Executors.newFixedThreadPool(2);
    CountDownLatch start = new CountDownLatch(1);
    List<Future<JsonNode>> results = new ArrayList<>();
    for (int i = 0; i < 2; i++) {
      String name = "동시" + i;
      String phone = "010-6000-000" + i;
      Callable<JsonNode> job =
          () -> {
            start.await();
            return submit(w, name, phone);
          };
      results.add(pool.submit(job));
    }
    start.countDown();
    for (Future<JsonNode> result : results) {
      result.get();
    }
    pool.shutdown();
    assertThat(statusCount(w, "SUBMITTED")).isEqualTo(1);
    assertThat(statusCount(w, "WAITING")).isEqualTo(1);
  }

  /** Validation, version and the permission to write. */
  @Test
  void settingsAreValidated() throws Exception {
    World w = world();
    problem(
            write(
                put(capacityPath(w)),
                w.owner,
                "{\"seats\":0,\"method\":\"MANUAL\",\"expectedVersion\":0}"),
            400,
            "VALIDATION_FAILED")
        .andExpect(jsonPath("$.errors[0].field").value("seats"));
    problem(
            write(
                put(capacityPath(w)),
                w.owner,
                "{\"seats\":5,\"method\":\"X\",\"expectedVersion\":0}"),
            400,
            "VALIDATION_FAILED")
        .andExpect(jsonPath("$.errors[0].field").value("method"));
    save(w, 5, "FIRST_COME", 0);
    problem(
        write(
            put(capacityPath(w)),
            w.owner,
            "{\"seats\":6,\"method\":\"FIRST_COME\",\"expectedVersion\":0}"),
        409,
        "CONCURRENT_MODIFICATION");
    problem(write(post(capacityPath(w) + "/draw"), w.owner, null), 409, "INVALID_STATE_TRANSITION")
        .andExpect(jsonPath("$.reason").value("NOT_LOTTERY"));
  }

  // ---- helpers ----

  private JsonNode save(World w, int seats, String method, int version) throws Exception {
    return json.readTree(
        ok(
            write(
                put(capacityPath(w)),
                w.owner,
                "{\"seats\":"
                    + seats
                    + ",\"method\":\""
                    + method
                    + "\",\"expectedVersion\":"
                    + version
                    + "}")));
  }

  private JsonNode state(World w) throws Exception {
    return json.readTree(ok(get(capacityPath(w)).cookie(w.owner)));
  }

  private JsonNode table(World w) throws Exception {
    return json.readTree(ok(get(eventPath(w) + "/applications/table").cookie(w.owner)));
  }

  private JsonNode publicForm(World w) throws Exception {
    return json.readTree(ok(get("/api/v1/public/events/" + w.eventId + "/forms/" + w.formId)));
  }

  private JsonNode participantHome(Cookie session) throws Exception {
    return json.readTree(ok(get("/api/v1/participant/home").cookie(session)));
  }

  private JsonNode submit(World w, String name, String phone) throws Exception {
    String body =
        "{\"birthDate\":\"20050315\",\"answers\":["
            + answer(w.nameId, name)
            + ","
            + answer(w.phoneId, phone)
            + "]}";
    int address = ADDRESS.incrementAndGet();
    String response =
        mvc.perform(
                post("/api/v1/public/events/" + w.eventId + "/forms/" + w.formId + "/applications")
                    .with(
                        request -> {
                          request.setRemoteAddr("10.9." + (address / 250) + "." + (address % 250));
                          return request;
                        })
                    .cookie(csrf())
                    .header(CSRF_HEADER, CSRF)
                    .header("Idempotency-Key", UUID.randomUUID().toString())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(body))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString(StandardCharsets.UTF_8);
    return json.readTree(response);
  }

  private static String answer(UUID fieldId, String text) {
    return "{\"fieldId\":\"" + fieldId + "\",\"text\":\"" + text + "\"}";
  }

  private String statusOf(World w, String name) {
    return jdbc.queryForObject(
        """
        SELECT a.status FROM applications a JOIN participants p ON p.id = a.participant_id
        WHERE a.event_id = ? AND p.name = ? ORDER BY a.revision DESC LIMIT 1
        """,
        String.class,
        w.eventId,
        name);
  }

  private UUID participantOf(World w, String name) {
    return jdbc.queryForObject(
        "SELECT id FROM participants WHERE event_id = ? AND name = ?", UUID.class, w.eventId, name);
  }

  private UUID applicationOf(World w, String name) {
    return jdbc.queryForObject(
        """
        SELECT a.id FROM applications a JOIN participants p ON p.id = a.participant_id
        WHERE a.event_id = ? AND p.name = ? AND a.status IN ('SUBMITTED', 'WAITING')
        """,
        UUID.class,
        w.eventId,
        name);
  }

  private int statusCount(World w, String status) {
    return count(
        "SELECT count(*) FROM applications WHERE event_id = ? AND status = ?", w.eventId, status);
  }

  private int auditCount(World w, String action) {
    return count(
        "SELECT count(*) FROM audit_logs WHERE event_id = ? AND action = ?", w.eventId, action);
  }

  private int count(String sql, Object... args) {
    return jdbc.queryForObject(sql, Integer.class, args);
  }

  private static MockHttpServletRequestBuilder write(
      MockHttpServletRequestBuilder request, Cookie session, String body) {
    request.cookie(session, csrf()).header(CSRF_HEADER, CSRF);
    if (body != null) {
      request.contentType(MediaType.APPLICATION_JSON).content(body);
    }
    return request;
  }

  private static MockHttpServletRequestBuilder participantWrite(
      MockHttpServletRequestBuilder request, Cookie session, String body) {
    return write(request, session, body);
  }

  private String ok(MockHttpServletRequestBuilder request) throws Exception {
    return mvc.perform(request)
        .andExpect(status().isOk())
        .andReturn()
        .getResponse()
        .getContentAsString(StandardCharsets.UTF_8);
  }

  private ResultActions problem(MockHttpServletRequestBuilder request, int httpStatus, String code)
      throws Exception {
    return mvc.perform(request)
        .andExpect(status().is(httpStatus))
        .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
        .andExpect(jsonPath("$.code").value(code));
  }

  private static Cookie csrf() {
    return new Cookie(CSRF_COOKIE, CSRF);
  }

  private static String eventPath(World w) {
    return "/api/v1/operator/events/" + w.eventId;
  }

  private static String capacityPath(World w) {
    return eventPath(w) + "/capacity";
  }

  /** A space, an owner, an ACTIVE event with an open form of 이름 and 전화. */
  private World world() throws Exception {
    UUID spaceId = UUID.randomUUID();
    UUID ownerId = UUID.randomUUID();
    jdbc.update("INSERT INTO spaces (id, name) VALUES (?, 'Home')", spaceId);
    jdbc.update("INSERT INTO users (id, display_name) VALUES (?, 'Owner')", ownerId);
    jdbc.update(
        "INSERT INTO members (space_id, user_id, role) VALUES (?, ?, 'OWNER')", spaceId, ownerId);
    Cookie owner =
        mvc.perform(
                post("/api/v1/operator/auth/login")
                    .cookie(csrf())
                    .header(CSRF_HEADER, CSRF)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"userId\":\"" + ownerId + "\"}"))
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
                    "{\"name\":\"행사\",\"startDate\":\"2060-03-01\",\"endDate\":\"2060-03-03\"}"))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString(StandardCharsets.UTF_8);
    UUID eventId = UUID.fromString(json.readTree(created).get("eventId").asString());
    jdbc.update("UPDATE events SET lifecycle_status = 'ACTIVE' WHERE id = ?", eventId);
    JsonNode form =
        json.readTree(
            mvc.perform(write(post(eventPath(eventId) + "/forms"), owner, "{}"))
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse()
                .getContentAsString(StandardCharsets.UTF_8));
    UUID formId = UUID.fromString(form.get("formId").asString());
    UUID nameId = null;
    UUID phoneId = null;
    for (JsonNode field : form.get("fields")) {
      String key = field.path("systemKey").asString("");
      UUID fieldId = UUID.fromString(field.get("fieldId").asString());
      if ("NAME".equals(key)) {
        nameId = fieldId;
      } else if ("PHONE".equals(key)) {
        phoneId = fieldId;
      } else {
        ok(
            write(
                patch(eventPath(eventId) + "/forms/" + formId + "/fields/" + fieldId),
                owner,
                "{\"hidden\":true}"));
      }
    }
    ok(
        write(
            patch(eventPath(eventId) + "/forms/" + formId),
            owner,
            "{\"acceptingApplications\":true}"));
    return new World(spaceId, eventId, formId, nameId, phoneId, owner);
  }

  private static String eventPath(UUID eventId) {
    return "/api/v1/operator/events/" + eventId;
  }

  private record World(
      UUID spaceId, UUID eventId, UUID formId, UUID nameId, UUID phoneId, Cookie owner) {}
}
