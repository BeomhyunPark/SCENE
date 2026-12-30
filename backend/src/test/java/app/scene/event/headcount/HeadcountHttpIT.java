package app.scene.event.headcount;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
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
 * 인원 확인 (#1496, DEC-176). One bus with 1조 (가조장, 나조원), 2조 (다조장, 라조원) and 마혼자 without a group; 바밖 is
 * in 1조 but not in the bus. Both publications are stored by SQL.
 */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class HeadcountHttpIT {

  private static final String CSRF = "csrf-token";
  private static final String MINE = "/api/v1/participant/headcounts/";
  private static final String HERE = "{\"present\":true}";
  private static final String NOT_HERE = "{\"present\":false}";

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;

  MockMvc mvc;
  UUID spaceId;
  UUID eventId;
  UUID formId;
  UUID ownerId;
  Cookie owner;
  UUID bus;
  Person lead1;
  Person mate1;
  Person lead2;
  Person mate2;
  Person alone;
  Person outside;

  private record Person(UUID id, Cookie session) {}

  @BeforeEach
  void world() throws Exception {
    mvc =
        MockMvcBuilders.webAppContextSetup(context)
            .addFilters(
                context.getBean(RequestIdFilter.class),
                context.getBean(SessionRepositoryFilter.class))
            .apply(SecurityMockMvcConfigurers.springSecurity())
            .build();
    spaceId = UUID.randomUUID();
    jdbc.update("INSERT INTO spaces (id, name) VALUES (?, 'Home')", spaceId);
    ownerId = user("Owner", "OWNER");
    owner = login(ownerId);
    eventId =
        UUID.fromString(
            json.readTree(
                    mvc.perform(
                            write(
                                post("/api/v1/operator/spaces/" + spaceId + "/events"),
                                owner,
                                "{\"name\":\"수련회\"}"))
                        .andExpect(status().isCreated())
                        .andReturn()
                        .getResponse()
                        .getContentAsString())
                .get("eventId")
                .asString());
    lifecycle("ACTIVE");
    List<UUID> forms =
        jdbc.queryForList("SELECT id FROM forms WHERE event_id = ?", UUID.class, eventId);
    formId = forms.isEmpty() ? UUID.randomUUID() : forms.get(0);
    if (forms.isEmpty()) {
      jdbc.update(
          "INSERT INTO forms (id, space_id, event_id) VALUES (?, ?, ?)", formId, spaceId, eventId);
    }
    lead1 = participant("가조장", "010-9000-0001");
    mate1 = participant("나조원", "010-9000-0002");
    lead2 = participant("다조장", "010-9000-0003");
    mate2 = participant("라조원", "010-9000-0004");
    alone = participant("마혼자", "010-9000-0005");
    outside = participant("바밖", "010-9000-0006");
    bus = UUID.randomUUID();
    jdbc.update(
        """
        INSERT INTO rides (
          id, space_id, event_id, name, sort_order, version, created_by, created_at, updated_at)
        VALUES (?, ?, ?, '1호차', 0, 0, ?, now(), now())
        """,
        bus,
        spaceId,
        eventId,
        ownerId);
    List<Person> riders = List.of(lead1, mate1, lead2, mate2, alone);
    for (Person rider : riders) {
      jdbc.update(
          """
          INSERT INTO ride_assignments (
            space_id, event_id, participant_id, ride_id, updated_by, updated_at)
          VALUES (?, ?, ?, ?, ?, now())
          """,
          spaceId,
          eventId,
          rider.id,
          bus,
          ownerId);
    }
    jdbc.update(
        """
        INSERT INTO ride_publications (
          id, space_id, event_id, board_version, snapshot, published_by, published_at)
        VALUES (?, ?, ?, 0, ?::jsonb, ?, now())
        """,
        UUID.randomUUID(),
        spaceId,
        eventId,
        "{\"rides\":[{\"rideId\":\""
            + bus
            + "\",\"leg\":\"OUTBOUND\",\"name\":\"1호차\",\"sortOrder\":0,\"memberIds\":"
            + json.writeValueAsString(riders.stream().map(Person::id).toList())
            + "}]}",
        ownerId);
    jdbc.update(
        """
        INSERT INTO group_publications (
          id, space_id, event_id, board_version, snapshot, published_by, published_at)
        VALUES (?, ?, ?, 0, ?::jsonb, ?, now())
        """,
        UUID.randomUUID(),
        spaceId,
        eventId,
        "{\"groups\":["
            + group("1조", 0, lead1, mate1, outside)
            + ","
            + group("2조", 1, lead2, mate2)
            + "]}",
        ownerId);
  }

  /** The 담당 counts everyone and a 조장 their own group in the bus; both fill the same count. */
  @Test
  void leadCountsTheVehicleAndLeadersTheirGroup() throws Exception {
    ok(write(put(leadPath()), owner, "{\"participantId\":\"" + alone.id + "\"}"));
    assertThat(board().get("rides").get(0).get("leadParticipantId").asString())
        .isEqualTo(alone.id.toString());

    JsonNode all = ok(get(ride()).cookie(alone.session));
    assertThat(all.propertyNames()).containsExactly("name", "present", "total", "sections");
    assertThat(all.get("name").asString()).isEqualTo("1호차");
    assertThat(sections(all)).containsExactly("1조:가조장,나조원", "2조:다조장,라조원", "null:마혼자");
    assertThat(all.toString()).doesNotContain("010-");
    JsonNode own = ok(get(ride()).cookie(lead1.session));
    assertThat(sections(own)).containsExactly("1조:가조장,나조원");

    assertThat(count(mark(ride(), lead1, mate1, HERE))).isEqualTo("1/2");
    // The same tap again changes nothing.
    assertThat(count(mark(ride(), lead1, mate1, HERE))).isEqualTo("1/2");
    assertThat(count(mark(ride(), alone, mate2, HERE))).isEqualTo("2/5");
    assertThat(count(mark(ride(), alone, mate2, NOT_HERE))).isEqualTo("1/5");
    assertThat(myRide(alone).get("headcount").toString())
        .isEqualTo("{\"rideId\":\"" + bus + "\",\"present\":1,\"total\":5}");
    assertThat(count(myRide(lead1).get("headcount"))).isEqualTo("1/2");
    assertThat(myRide(mate1).get("headcount").isNull()).isTrue();

    // 다시 세기 clears only the people the reader counts.
    mark(ride(), alone, mate2, HERE);
    assertThat(count(ok(write(delete(ride() + "/members"), lead1.session, null)))).isEqualTo("0/2");
    assertThat(count(ok(get(ride()).cookie(alone.session)))).isEqualTo("1/5");
  }

  /** Everyone else gets the same 404, and nobody marks outside what they count. */
  @Test
  void othersCannotReadOrMark() throws Exception {
    problem(get(ride()).cookie(mate1.session), 404, "RESOURCE_NOT_FOUND");
    problem(get(ride()).cookie(alone.session), 404, "RESOURCE_NOT_FOUND");
    problem(get(ride()).cookie(outside.session), 404, "RESOURCE_NOT_FOUND");
    problem(get(MINE + "group").cookie(mate1.session), 404, "RESOURCE_NOT_FOUND");
    problem(
        get(MINE + "rides/" + UUID.randomUUID()).cookie(lead1.session), 404, "RESOURCE_NOT_FOUND");
    problem(markRequest(ride(), lead1, mate2, HERE), 404, "RESOURCE_NOT_FOUND");
    problem(markRequest(ride(), lead1, outside, HERE), 404, "RESOURCE_NOT_FOUND");
    problem(markRequest(ride(), lead1, mate1, "{}"), 400, "VALIDATION_FAILED");
    mvc.perform(
            put(ride() + "/members/" + mate1.id)
                .cookie(lead1.session)
                .contentType(MediaType.APPLICATION_JSON)
                .content(HERE))
        .andExpect(status().isForbidden());
    lifecycle("ENDED");
    problem(markRequest(ride(), lead1, mate1, HERE), 409, "EVENT_ENDED");
  }

  /** A phone comes one person at a time, only while they are not here, and is recorded. */
  @Test
  void callingLeavesARecord() throws Exception {
    String path = ride() + "/members/" + mate1.id + "/contact";
    assertThat(ok(get(path).cookie(lead1.session)).get("phone").asString())
        .isEqualTo("010-9000-0002");
    assertThat(
            jdbc.queryForObject(
                "SELECT channel || '|' || (detail ->> 'targetId') FROM privacy_logs"
                    + " WHERE event_id = ? AND actor_participant_id = ?"
                    + " AND subject_participant_id = ?",
                String.class,
                eventId,
                lead1.id,
                mate1.id))
        .isEqualTo("PARTICIPANT_HEADCOUNT|" + bus);
    mark(ride(), lead1, mate1, HERE);
    problem(get(path).cookie(lead1.session), 404, "RESOURCE_NOT_FOUND");
    problem(
        get(ride() + "/members/" + mate2.id + "/contact").cookie(lead1.session),
        404,
        "RESOURCE_NOT_FOUND");
    assertThat(jdbcCount("SELECT count(*) FROM privacy_logs WHERE event_id = ?")).isEqualTo(1);
  }

  /** A group is counted apart from the bus, without members who left; a round ends by itself. */
  @Test
  void groupCountIsItsOwnAndARoundEnds() throws Exception {
    mark(ride(), lead1, mate1, HERE);
    JsonNode group = ok(get(MINE + "group").cookie(lead1.session));
    assertThat(group.get("name").asString()).isEqualTo("1조");
    assertThat(count(group)).isEqualTo("0/3");
    assertThat(group.get("sections").get(0).get("members").get(0).get("notArrived").asBoolean())
        .isFalse();

    UUID checkIn = checkIn(lead1);
    checkIn(outside);
    jdbc.update(
        """
        INSERT INTO departures (
          id, space_id, event_id, participant_id, status, method, departed_at, departed_by)
        VALUES (?, ?, ?, ?, 'DEPARTED', 'MANUAL', now(), ?)
        """,
        UUID.randomUUID(),
        spaceId,
        eventId,
        outside.id,
        ownerId);
    group = mark(MINE + "group", lead1, lead1, HERE);
    assertThat(checkIn).isNotNull();
    assertThat(count(group)).isEqualTo("1/2");
    JsonNode members = group.get("sections").get(0).get("members");
    assertThat(members.get(0).get("notArrived").asBoolean()).isFalse();
    assertThat(members.get(1).get("notArrived").asBoolean()).isTrue();
    assertThat(
            count(
                ok(get("/api/v1/participant/group").cookie(lead1.session))
                    .get("leaderView")
                    .get("headcount")))
        .isEqualTo("1/2");

    jdbc.update(
        "UPDATE headcount_marks SET marked_at = now() - interval '7 hours' WHERE event_id = ?",
        eventId);
    assertThat(count(ok(get(MINE + "group").cookie(lead1.session)))).isEqualTo("0/2");
    // The first tap of a new round does not bring the old marks back.
    assertThat(count(mark(MINE + "group", lead1, mate1, HERE))).isEqualTo("1/2");
  }

  /** The operator chooses a rider as 담당, sees every vehicle and marks like the 담당. */
  @Test
  void operatorChoosesTheLeadAndCounts() throws Exception {
    problem(
        write(put(leadPath()), owner, "{\"participantId\":\"" + outside.id + "\"}"),
        409,
        "CONFLICT");
    problem(write(put(leadPath()), owner, "{}"), 400, "VALIDATION_FAILED");
    ok(write(put(leadPath()), owner, "{\"participantId\":\"" + mate2.id + "\"}"));
    assertThat(count(mark(ride(), mate2, alone, HERE))).isEqualTo("1/5");
    assertThat(ok(get(counts()).cookie(owner)).toString())
        .isEqualTo("[{\"rideId\":\"" + bus + "\",\"present\":1,\"total\":5}]");
    String one = counts() + "/" + bus;
    assertThat(count(ok(write(put(one + "/members/" + lead1.id), owner, HERE)))).isEqualTo("2/5");
    assertThat(ok(get(one + "/members/" + mate1.id + "/contact").cookie(owner)).get("phone"))
        .isNotNull();
    assertThat(
            jdbcCount(
                "SELECT count(*) FROM audit_logs WHERE event_id = ?"
                    + " AND action = 'APPLICANT_CONTACTS_VIEWED'"))
        .isEqualTo(1);
    assertThat(count(ok(write(delete(one + "/members"), owner, null)))).isEqualTo("0/5");

    // Moved out of the vehicle, the person is no longer shown as its 담당.
    jdbc.update("DELETE FROM ride_assignments WHERE participant_id = ?", mate2.id);
    assertThat(board().get("rides").get(0).get("leadParticipantId").isNull()).isTrue();
    ok(write(put(leadPath()), owner, "{\"participantId\":null}"));
    problem(get(ride()).cookie(mate2.session), 404, "RESOURCE_NOT_FOUND");

    UUID staff = user("Staff", "MEMBER");
    jdbc.update(
        "INSERT INTO event_users (space_id, event_id, user_id, role) VALUES (?, ?, ?, 'STAFF')",
        spaceId,
        eventId,
        staff);
    Cookie session = login(staff);
    problem(get(counts()).cookie(session), 403, "FORBIDDEN");
    problem(write(put(leadPath()), session, "{\"participantId\":null}"), 403, "FORBIDDEN");
    problem(write(put(one + "/members/" + lead1.id), session, HERE), 403, "FORBIDDEN");
  }

  // ---- requests ----

  private String ride() {
    return MINE + "rides/" + bus;
  }

  private String counts() {
    return "/api/v1/operator/events/" + eventId + "/headcounts/rides";
  }

  private String leadPath() {
    return "/api/v1/operator/events/" + eventId + "/rides/" + bus + "/lead";
  }

  private JsonNode board() throws Exception {
    return ok(get("/api/v1/operator/events/" + eventId + "/ride-board").cookie(owner));
  }

  private JsonNode myRide(Person person) throws Exception {
    return ok(get("/api/v1/participant/rides").cookie(person.session)).get("myRide");
  }

  private JsonNode mark(String base, Person by, Person whom, String body) throws Exception {
    return ok(markRequest(base, by, whom, body));
  }

  private MockHttpServletRequestBuilder markRequest(
      String base, Person by, Person whom, String body) {
    return write(put(base + "/members/" + whom.id), by.session, body);
  }

  private static String count(JsonNode node) {
    return node.get("present").asInt() + "/" + node.get("total").asInt();
  }

  private static List<String> sections(JsonNode view) {
    List<String> out = new ArrayList<>();
    for (JsonNode section : view.get("sections")) {
      List<String> names = new ArrayList<>();
      section.get("members").forEach(member -> names.add(member.get("name").asString()));
      out.add(
          (section.get("name").isNull() ? "null" : section.get("name").asString())
              + ":"
              + String.join(",", names));
    }
    return out;
  }

  private JsonNode ok(MockHttpServletRequestBuilder request) throws Exception {
    return json.readTree(
        mvc.perform(request)
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString(StandardCharsets.UTF_8));
  }

  private void problem(MockHttpServletRequestBuilder request, int httpStatus, String code)
      throws Exception {
    mvc.perform(request)
        .andExpect(status().is(httpStatus))
        .andExpect(jsonPath("$.code").value(code));
  }

  private static MockHttpServletRequestBuilder write(
      MockHttpServletRequestBuilder request, Cookie session, String body) {
    request.cookie(session, new Cookie("XSRF-TOKEN", CSRF)).header("X-XSRF-TOKEN", CSRF);
    if (body != null) {
      request.contentType(MediaType.APPLICATION_JSON).content(body);
    }
    return request;
  }

  // ---- data ----

  private String group(String name, int order, Person... members) {
    List<String> out = new ArrayList<>();
    for (Person member : members) {
      out.add("{\"participantId\":\"" + member.id + "\",\"leader\":" + out.isEmpty() + "}");
    }
    return "{\"groupId\":\""
        + UUID.randomUUID()
        + "\",\"name\":\""
        + name
        + "\",\"sortOrder\":"
        + order
        + ",\"members\":["
        + String.join(",", out)
        + "]}";
  }

  private Person participant(String name, String phone) {
    UUID id = UUID.randomUUID();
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
        phone.substring(phone.length() - 4));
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
    return new Person(id, ParticipantSessions.open(jdbc, spaceId, eventId, id));
  }

  private UUID checkIn(Person person) {
    UUID id = UUID.randomUUID();
    jdbc.update(
        """
        INSERT INTO checkins (
          id, space_id, event_id, participant_id, status, method, checked_in_at, checked_in_by)
        VALUES (?, ?, ?, ?, 'CHECKED_IN', 'MANUAL', now(), ?)
        """,
        id,
        spaceId,
        eventId,
        person.id,
        ownerId);
    return id;
  }

  private void lifecycle(String status) {
    jdbc.update("UPDATE events SET lifecycle_status = ? WHERE id = ?", status, eventId);
  }

  private int jdbcCount(String sql) {
    return jdbc.queryForObject(sql, Integer.class, eventId);
  }

  private UUID user(String name, String role) {
    UUID id = UUID.randomUUID();
    jdbc.update("INSERT INTO users (id, display_name) VALUES (?, ?)", id, name);
    jdbc.update(
        "INSERT INTO members (space_id, user_id, role) VALUES (?, ?, ?)", spaceId, id, role);
    return id;
  }

  private Cookie login(UUID userId) throws Exception {
    Cookie cookie =
        mvc.perform(
                post("/api/v1/operator/auth/login")
                    .cookie(new Cookie("XSRF-TOKEN", CSRF))
                    .header("X-XSRF-TOKEN", CSRF)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"userId\":\"" + userId + "\"}"))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getCookie("SCENE_SESSION");
    assertThat(cookie).isNotNull();
    return cookie;
  }
}
