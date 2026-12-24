package app.scene.event.emergency;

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
 * 비상 연락 (DEC-160). Each test names the 시험 조건 of api.md "비상 연락" it covers. The event runs 2027-01-22
 * to 01-24.
 */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class EmergencyContactHttpIT {

  private static final String OPERATOR_COOKIE = "SCENE_SESSION";
  private static final String CSRF_COOKIE = "XSRF-TOKEN";
  private static final String CSRF_HEADER = "X-XSRF-TOKEN";
  private static final String CSRF = "csrf-token";
  private static final String HOME = "/api/v1/participant/home";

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

  /**
   * 시험 조건 1: save replaces the lines in order, trims them, audits the count, same lines store
   * nothing.
   */
  @Test
  void savesLinesInOrder() throws Exception {
    World w = world();
    assertThat(read(w, w.owner).toString()).isEqualTo("{\"contacts\":[]}");

    JsonNode saved =
        json.readTree(
            ok(
                write(
                    put(path(w)),
                    w.owner,
                    "{\"contacts\":[{\"name\":\" 담당자  김은혜"
                        + " \",\"phone\":\"010-2345-6789\"},{\"name\":\"숙소\",\"phone\":\"\",\"address\":\"경기"
                        + " 포천시 산정호수로\"},"
                        + "{\"name\":\"영사콜센터\",\"phone\":\"+82-2-3210-0404\",\"address\":null}]}")));
    assertThat(saved.toString())
        .isEqualTo(
            "{\"contacts\":["
                + "{\"name\":\"담당자 김은혜\",\"phone\":\"010-2345-6789\",\"address\":null},"
                + "{\"name\":\"숙소\",\"phone\":null,\"address\":\"경기 포천시 산정호수로\"},"
                + "{\"name\":\"영사콜센터\",\"phone\":\"+82-2-3210-0404\",\"address\":null}]}");
    assertThat(read(w, w.owner)).isEqualTo(saved);
    assertThat(auditCount(w)).isEqualTo(1);
    assertThat(
            jdbc.queryForObject(
                "SELECT detail::text FROM audit_logs WHERE event_id = ? AND action = ?",
                String.class,
                w.eventId,
                "EMERGENCY_CONTACTS_UPDATED"))
        .doesNotContain("010")
        .contains("3");

    ok(
        write(
            put(path(w)),
            w.owner,
            "{\"contacts\":["
                + "{\"name\":\"담당자 김은혜\",\"phone\":\"010-2345-6789\"},"
                + "{\"name\":\"숙소\",\"address\":\"경기 포천시 산정호수로\"},"
                + "{\"name\":\"영사콜센터\",\"phone\":\"+82-2-3210-0404\"}]}"));
    assertThat(auditCount(w)).isEqualTo(1);

    ok(write(put(path(w)), w.owner, "{\"contacts\":[]}"));
    assertThat(read(w, w.owner).toString()).isEqualTo("{\"contacts\":[]}");
    assertThat(auditCount(w)).isEqualTo(2);
  }

  /** 시험 조건 2: a line needs a name and a phone or an address; phones are digits and marks. */
  @Test
  void refusesBadLines() throws Exception {
    World w = world();
    invalid(w, "{}", "contacts");
    invalid(w, "{\"contacts\":{}}", "contacts");
    invalid(w, "{\"contacts\":[{\"phone\":\"010\"}]}", "name");
    invalid(w, "{\"contacts\":[{\"name\":\"  \",\"phone\":\"010\"}]}", "name");
    invalid(w, "{\"contacts\":[{\"name\":\"담당자\"}]}", "phone");
    invalid(w, "{\"contacts\":[{\"name\":\"담당자\",\"phone\":\"전화해\"}]}", "phone");
    invalid(w, "{\"contacts\":[{\"name\":\"담당자\",\"phone\":12}]}", "phone");
    invalid(w, "{\"contacts\":[{\"name\":\"" + "가".repeat(61) + "\",\"phone\":\"010\"}]}", "name");
    StringBuilder many = new StringBuilder("{\"contacts\":[");
    for (int i = 0; i < 21; i++) {
      many.append(i == 0 ? "" : ",")
          .append("{\"name\":\"n")
          .append(i)
          .append("\",\"phone\":\"1\"}");
    }
    invalid(w, many.append("]}").toString(), "contacts");
    assertThat(auditCount(w)).isZero();
  }

  /** 시험 조건 3: STAFF reads, only who may change the event saves; ARCHIVED takes no save. */
  @Test
  void permissions() throws Exception {
    World w = world();
    Cookie staff = login(w.operator("Staff", "STAFF"));
    assertThat(read(w, staff).toString()).isEqualTo("{\"contacts\":[]}");
    problem(write(put(path(w)), staff, "{\"contacts\":[]}"), 403, "FORBIDDEN");
    lifecycle(w.eventId, "ARCHIVED");
    problem(write(put(path(w)), w.owner, "{\"contacts\":[]}"), 409, "EVENT_ARCHIVED");
  }

  /** 시험 조건 4: the participant home carries the lines and raises home; an ended event shows none. */
  @Test
  void participantHomeShowsLinesWhileTheEventRuns() throws Exception {
    World w = world();
    Cookie person = w.participant("김하늘");
    assertThat(home(person).get("emergencyContacts").toString()).isEqualTo("[]");
    long before = homeVersion(w);
    ok(
        write(
            put(path(w)),
            w.owner,
            "{\"contacts\":[{\"name\":\"가까운 병원\",\"phone\":\"031-539-9114\","
                + "\"address\":\"경기 포천시 포천로 1648\"}]}"));
    assertThat(homeVersion(w)).isGreaterThan(before);
    assertThat(home(person).get("emergencyContacts").toString())
        .isEqualTo(
            "[{\"name\":\"가까운 병원\",\"phone\":\"031-539-9114\","
                + "\"address\":\"경기 포천시 포천로 1648\"}]");

    lifecycle(w.eventId, "ENDED");
    assertThat(home(person).get("emergencyContacts").toString()).isEqualTo("[]");
    lifecycle(w.eventId, "ACTIVE");
    // The last day was two days ago: the session still holds (8 days), the lines are gone.
    jdbc.update(
        "UPDATE events SET start_date = CURRENT_DATE - 3, end_date = CURRENT_DATE - 2"
            + " WHERE id = ?",
        w.eventId);
    assertThat(home(person).get("emergencyContacts").toString()).isEqualTo("[]");
  }

  private JsonNode read(World w, Cookie session) throws Exception {
    return json.readTree(ok(get(path(w)).cookie(session)));
  }

  private JsonNode home(Cookie person) throws Exception {
    return json.readTree(ok(get(HOME).cookie(person)));
  }

  private long homeVersion(World w) {
    Long value =
        jdbc
            .queryForList(
                "SELECT home FROM participant_feed_versions WHERE event_id = ?",
                Long.class,
                w.eventId)
            .stream()
            .findFirst()
            .orElse(0L);
    return value == null ? 0 : value;
  }

  private void invalid(World w, String body, String field) throws Exception {
    problem(write(put(path(w)), w.owner, body), 400, "VALIDATION_FAILED")
        .andExpect(jsonPath("$.errors[0].field").value(field));
  }

  private int auditCount(World w) {
    return jdbc.queryForObject(
        "SELECT count(*) FROM audit_logs WHERE event_id = ? AND action = ?",
        Integer.class,
        w.eventId,
        "EMERGENCY_CONTACTS_UPDATED");
  }

  private static String path(World w) {
    return "/api/v1/operator/events/" + w.eventId + "/emergency-contacts";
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

  /** A space with an ACTIVE 3-day event created by its owner, and its form. */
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
    return new World(spaceId, eventId, formId, owner);
  }

  private final class World {
    final UUID spaceId;
    final UUID eventId;
    final UUID formId;
    final Cookie owner;

    World(UUID spaceId, UUID eventId, UUID formId, Cookie owner) {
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
    Cookie participant(String name) {
      UUID id = UUID.randomUUID();
      jdbc.update(
          """
          INSERT INTO participants (
            id, space_id, event_id, name, phone, phone_hash, phone_last4, created_at, updated_at)
          VALUES (?, ?, ?, ?, '010-1000-1000', ?, '1000', now(), now())
          """,
          id,
          spaceId,
          eventId,
          name,
          "h".repeat(64));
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
