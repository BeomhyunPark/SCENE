package app.scene.event.printout;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.common.web.RequestIdFilter;
import app.scene.support.CheckIns;
import app.scene.support.PostgresTestcontainer;
import app.scene.support.StableText;
import jakarta.servlet.http.Cookie;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Map;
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
 * The print sheets read (J11 #960, api.md "인쇄본"): only the published groups and rooms reach it, a
 * withdrawn person is left out, the phone is cut to four digits and only with the contact key, and
 * PARTICIPANT_READ opens it. The form is stored by SQL like {@link
 * app.scene.event.room.RoomDeskHttpIT}.
 */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class PrintoutHttpIT {

  private static final String OPERATOR_COOKIE = "SCENE_SESSION";
  private static final String CSRF_COOKIE = "XSRF-TOKEN";
  private static final String CSRF_HEADER = "X-XSRF-TOKEN";
  private static final String CSRF = "csrf-token";

  private static final String ATTENDANCE_OPTIONS =
      "{\"options\":[{\"optionId\":\"opt_full\",\"label\":\"전체\"}]}";
  private static final String LODGING_OPTIONS =
      "{\"options\":[{\"optionId\":\"opt_n1\",\"label\":\"첫째 밤\"},"
          + "{\"optionId\":\"opt_n2\",\"label\":\"둘째 밤\"}]}";
  private static final String NO_LODGING_OPTIONS =
      "{\"options\":[{\"optionId\":\"opt_no_lodging\",\"label\":\"숙박 안 함\"}]}";
  private static final String FULL = "{\"optionId\":\"opt_full\"}";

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
  void beforeAnyPublicationBothSheetsAreEmpty() throws Exception {
    World w = world();
    w.participant("가조원", "010-1111-2222", FULL);

    JsonNode sheet = printout(w, w.owner);

    assertThat(sheet.get("groups").get("publishedAt").isNull()).isTrue();
    assertThat(sheet.get("groups").get("groups")).isEmpty();
    assertThat(sheet.get("rooms").get("publishedAt").isNull()).isTrue();
    assertThat(sheet.get("rooms").get("rooms")).isEmpty();
    assertThat(sheet.get("rides").get("publishedAt").isNull()).isTrue();
    assertThat(sheet.get("rides").get("rides")).isEmpty();
  }

  @Test
  void onlyThePublishedGroupsAndRoomsAreOnPaperWithoutWithdrawnPeople() throws Exception {
    World w = world();
    UUID lead = w.participant("가조장", "010-1111-2001", FULL);
    UUID mate = w.participant("나조원", "010-1111-2002", FULL);
    UUID gone = w.participant("다취소", "010-1111-2003", FULL);
    UUID late = w.participant("라나중", "010-1111-2004", FULL);

    String g1 = createGroup(w, "1조");
    assign(
        w,
        "group-assignments",
        change(lead, "fromGroupId", null, "toGroupId", g1),
        change(mate, "fromGroupId", null, "toGroupId", g1),
        change(gone, "fromGroupId", null, "toGroupId", g1));
    String r1 = createRoom(w, "301호", "본관 3층");
    assign(
        w,
        "room-assignments",
        change(lead, "fromRoomId", null, "toRoomId", r1),
        change(gone, "fromRoomId", null, "toRoomId", r1));
    publishGroups(w);
    publishRooms(w);
    // after the publication: a working-copy move that was never published, and a withdrawal.
    assign(w, "group-assignments", change(late, "fromGroupId", null, "toGroupId", g1));
    jdbc.update("UPDATE applications SET status = 'WITHDRAWN' WHERE participant_id = ?", gone);

    JsonNode sheet = printout(w, w.owner);

    JsonNode groups = sheet.get("groups");
    assertThat(groups.get("contactIncluded").asBoolean()).isTrue();
    assertThat(groups.get("groups")).hasSize(1);
    JsonNode group = groups.get("groups").get(0);
    assertThat(group.get("name").asString()).isEqualTo("1조");
    assertThat(names(group.get("members"), "name")).containsExactly("가조장", "나조원");
    JsonNode first = group.get("members").get(0);
    assertThat(first.get("phoneLast4").asString()).isEqualTo("2001");
    assertThat(first.get("room").asString()).isEqualTo("301호");
    assertThat(group.get("members").get(1).get("room").isNull()).isTrue();

    JsonNode room = sheet.get("rooms").get("rooms").get(0);
    assertThat(room.get("name").asString()).isEqualTo("301호");
    assertThat(room.get("locationNote").asString()).isEqualTo("본관 3층");
    assertThat(names(room.get("members"), "name")).containsExactly("가조장");
    assertThat(room.get("members").get(0).get("group").asString()).isEqualTo("1조");
  }

  @Test
  void thePublishedVehiclesAreThereGoingFirstWithoutFlightsAndDriverNotes() throws Exception {
    World w = world();
    jdbc.update(
        "INSERT INTO event_features (space_id, event_id, feature, enabled_at)"
            + " VALUES (?, ?, 'rides', now()) ON CONFLICT DO NOTHING",
        w.spaceId,
        w.eventId);
    UUID one = w.participant("가탑승", "010-1111-3001", FULL);
    UUID gone = w.participant("나취소", "010-1111-3002", FULL);
    String g1 = createGroup(w, "1조");
    assign(w, "group-assignments", change(one, "fromGroupId", null, "toGroupId", g1));
    publishGroups(w);

    String back = createRide(w, "RETURN", "VEHICLE", "돌아오는 버스");
    String bus = createRide(w, "OUTBOUND", "VEHICLE", "1호차");
    createRide(w, "OUTBOUND", "FLIGHT", "KE101");
    assign(
        w,
        "ride-assignments",
        change(one, "fromRideId", null, "toRideId", bus),
        change(gone, "fromRideId", null, "toRideId", bus));
    ok(
        write(
            post(eventPath(w) + "/ride-assignments"),
            w.owner,
            "{\"leg\":\"RETURN\",\"kind\":\"VEHICLE\",\"changes\":["
                + change(one, "fromRideId", null, "toRideId", back)
                + "]}"));
    ok(
        write(
            post(eventPath(w) + "/rides/publish"),
            w.owner,
            "{\"expectedBoardVersion\":"
                + version(w, "ride-board")
                + ",\"confirmUnassigned\":true,\"notify\":false}"));
    createRide(w, "OUTBOUND", "VEHICLE", "공개 전 버스");
    jdbc.update("UPDATE applications SET status = 'WITHDRAWN' WHERE participant_id = ?", gone);

    JsonNode sheet = printout(w, w.owner);
    JsonNode rides = sheet.get("rides").get("rides");
    assertThat(names(rides, "name")).containsExactly("1호차", "돌아오는 버스");
    JsonNode first = rides.get(0);
    assertThat(first.get("leg").asString()).isEqualTo("OUTBOUND");
    assertThat(first.get("meetingPoint").asString()).isEqualTo("교회 앞");
    assertThat(first.get("departureDay").asInt()).isEqualTo(1);
    assertThat(first.get("departureTime").asString()).isEqualTo("08:00");
    assertThat(names(first.get("members"), "name")).containsExactly("가탑승");
    assertThat(first.get("members").get(0).get("group").asString()).isEqualTo("1조");
    assertThat(StableText.of(sheet)).doesNotContain("기사님 번호");
  }

  @Test
  void participantReadOpensItAndThePhoneNeedsTheContactKey() throws Exception {
    World w = world();
    UUID p = w.participant("가조원", "010-1111-2222", FULL);
    String g1 = createGroup(w, "1조");
    assign(w, "group-assignments", change(p, "fromGroupId", null, "toGroupId", g1));
    publishGroups(w);

    UUID reader = w.operator("읽기", "STAFF");
    mvc.perform(get(eventPath(w) + "/printout").cookie(login(reader)))
        .andExpect(status().isForbidden());

    grant(w, reader, "PARTICIPANT_READ");
    JsonNode without = printout(w, login(reader));
    assertThat(without.get("groups").get("contactIncluded").asBoolean()).isFalse();
    JsonNode member = without.get("groups").get("groups").get(0).get("members").get(0);
    assertThat(member.get("name").asString()).isEqualTo("가조원");
    assertThat(member.get("phoneLast4").isNull()).isTrue();
    assertThat(StableText.of(without)).doesNotContain("2222");

    grant(w, reader, "PARTICIPANT_CONTACT_READ");
    JsonNode with = printout(w, login(reader));
    assertThat(
            with.get("groups")
                .get("groups")
                .get(0)
                .get("members")
                .get(0)
                .get("phoneLast4")
                .asString())
        .isEqualTo("2222");
    assertThat(StableText.of(with)).doesNotContain("1111");
  }

  @Test
  void spaceAdminWithoutAnOperatorRowSeesTheSheetButNotThePhone() throws Exception {
    World w = world();
    UUID p = w.participant("가조원", "010-1111-2222", FULL);
    String g1 = createGroup(w, "1조");
    assign(w, "group-assignments", change(p, "fromGroupId", null, "toGroupId", g1));
    publishGroups(w);

    UUID admin = user("Space Admin");
    jdbc.update(
        "INSERT INTO members (space_id, user_id, role) VALUES (?, ?, 'ADMIN')", w.spaceId, admin);
    JsonNode sheet = printout(w, login(admin));
    assertThat(sheet.get("groups").get("contactIncluded").asBoolean()).isFalse();
    JsonNode member = sheet.get("groups").get("groups").get(0).get("members").get(0);
    assertThat(member.get("name").asString()).isEqualTo("가조원");
    assertThat(member.get("phoneLast4").isNull()).isTrue();
    assertThat(StableText.of(sheet)).doesNotContain("2222");
  }

  private static java.util.List<String> names(JsonNode list, String field) {
    java.util.List<String> out = new java.util.ArrayList<>();
    list.forEach(n -> out.add(n.get(field).asString()));
    return out;
  }

  private JsonNode printout(World w, Cookie session) throws Exception {
    return json.readTree(ok(get(eventPath(w) + "/printout").cookie(session)));
  }

  private String createGroup(World w, String name) throws Exception {
    String body = json.writeValueAsString(Map.of("name", name));
    return json.readTree(created(write(post(eventPath(w) + "/groups"), w.owner, body)))
        .get("group")
        .get("groupId")
        .asString();
  }

  private String createRoom(World w, String name, String note) throws Exception {
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("name", name);
    body.put("locationNote", note);
    body.put("capacity", null);
    body.put("genderOptionId", null);
    return json.readTree(
            created(write(post(eventPath(w) + "/rooms"), w.owner, json.writeValueAsString(body))))
        .get("room")
        .get("roomId")
        .asString();
  }

  private String createRide(World w, String leg, String kind, String name) throws Exception {
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("leg", leg);
    body.put("kind", kind);
    body.put("name", name);
    body.put("meetingPoint", "교회 앞");
    body.put("departureDay", 1);
    body.put("departureTime", "08:00");
    if ("VEHICLE".equals(kind)) {
      body.put("driverNote", "기사님 번호");
    }
    return json.readTree(
            created(write(post(eventPath(w) + "/rides"), w.owner, json.writeValueAsString(body))))
        .get("ride")
        .get("rideId")
        .asString();
  }

  private void assign(World w, String path, String... changes) throws Exception {
    ok(
        write(
            post(eventPath(w) + "/" + path),
            w.owner,
            "{\"changes\":[" + String.join(",", changes) + "]}"));
  }

  private static String change(
      UUID participantId, String fromKey, String from, String toKey, String to) {
    return "{\"participantId\":\""
        + participantId
        + "\",\""
        + fromKey
        + "\":"
        + (from == null ? "null" : "\"" + from + "\"")
        + ",\""
        + toKey
        + "\":"
        + (to == null ? "null" : "\"" + to + "\"")
        + "}";
  }

  private long version(World w, String board) throws Exception {
    return json.readTree(ok(get(eventPath(w) + "/" + board).cookie(w.owner)))
        .get("boardVersion")
        .asLong();
  }

  private void publishGroups(World w) throws Exception {
    ok(
        write(
            post(eventPath(w) + "/groups/publish"),
            w.owner,
            "{\"expectedBoardVersion\":"
                + version(w, "group-board")
                + ",\"confirmUnassigned\":true,\"notify\":false}"));
  }

  private void publishRooms(World w) throws Exception {
    ok(
        write(
            post(eventPath(w) + "/rooms/publish"),
            w.owner,
            "{\"expectedBoardVersion\":"
                + version(w, "room-board")
                + ",\"confirmUnassigned\":true,\"confirmNotLodging\":true,\"notify\":false}"));
  }

  private void grant(World w, UUID userId, String permission) {
    jdbc.update(
        """
        INSERT INTO event_user_permissions (
          space_id, event_id, user_id, permission, effect, granted_by, granted_at)
        VALUES (?, ?, ?, ?, 'GRANT', ?, now())
        """,
        w.spaceId,
        w.eventId,
        userId,
        permission,
        w.ownerId);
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
        .getContentAsString(StandardCharsets.UTF_8);
  }

  private String created(MockHttpServletRequestBuilder request) throws Exception {
    return mvc.perform(request)
        .andExpect(status().isCreated())
        .andReturn()
        .getResponse()
        .getContentAsString(StandardCharsets.UTF_8);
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

  private UUID user(String name) {
    UUID id = UUID.randomUUID();
    jdbc.update("INSERT INTO users (id, display_name) VALUES (?, ?)", id, name);
    return id;
  }

  private static String eventPath(World w) {
    return "/api/v1/operator/events/" + w.eventId;
  }

  /**
   * A space with an ACTIVE event, a SLOTS setup with two nights, a SYSTEM 이름 question and the
   * ATTENDANCE, LODGING and NO_LODGING questions.
   */
  private World world() throws Exception {
    UUID spaceId = UUID.randomUUID();
    jdbc.update("INSERT INTO spaces (id, name) VALUES (?, 'Home')", spaceId);
    UUID ownerId = user("Owner");
    jdbc.update(
        "INSERT INTO members (space_id, user_id, role) VALUES (?, ?, 'OWNER')", spaceId, ownerId);
    Cookie owner = login(ownerId);
    String created =
        created(
            write(
                post("/api/v1/operator/spaces/" + spaceId + "/events"),
                owner,
                "{\"name\":\"수련회\"}"));
    UUID eventId = UUID.fromString(json.readTree(created).get("eventId").asString());
    jdbc.update("UPDATE events SET lifecycle_status = 'ACTIVE' WHERE id = ?", eventId);
    CheckIns.dayReached(jdbc, eventId);
    UUID formId =
        jdbc.queryForList("SELECT id FROM forms WHERE event_id = ?", UUID.class, eventId).stream()
            .findFirst()
            .orElse(null);
    if (formId == null) {
      formId = UUID.randomUUID();
      jdbc.update(
          "INSERT INTO forms (id, space_id, event_id) VALUES (?, ?, ?)", formId, spaceId, eventId);
    }
    jdbc.update(
        "UPDATE forms SET setup = ?::jsonb WHERE id = ?",
        "{\"generatedFor\":{\"startDate\":\"2027-01-22\",\"endDate\":\"2027-01-24\"},"
            + "\"attendance\":{\"partial\":true,\"worshipOnly\":true,\"mode\":\"SLOTS\"}}",
        formId);
    World w = new World(spaceId, eventId, formId, ownerId, owner);
    w.nameField = w.systemField("NAME", "이름");
    w.attendanceField = w.preset("ATTENDANCE", "SINGLE_CHOICE", ATTENDANCE_OPTIONS);
    w.preset("LODGING", "MULTI_CHOICE", LODGING_OPTIONS);
    w.preset("NO_LODGING", "MULTI_CHOICE", NO_LODGING_OPTIONS);
    return w;
  }

  private final class World {
    final UUID spaceId;
    final UUID eventId;
    final UUID formId;
    final Cookie owner;
    final UUID ownerId;
    UUID nameField;
    UUID attendanceField;
    int submitted;

    World(UUID spaceId, UUID eventId, UUID formId, UUID ownerId, Cookie owner) {
      this.ownerId = ownerId;
      this.spaceId = spaceId;
      this.eventId = eventId;
      this.formId = formId;
      this.owner = owner;
    }

    UUID operator(String name, String role) {
      UUID id = user(name);
      jdbc.update(
          "INSERT INTO members (space_id, user_id, role) VALUES (?, ?, 'MEMBER')", spaceId, id);
      jdbc.update(
          "INSERT INTO event_users (space_id, event_id, user_id, role) VALUES (?, ?, ?, ?)",
          spaceId,
          eventId,
          id,
          role);
      return id;
    }

    /** The form's SYSTEM question with this key, made when the event did not make one. */
    UUID systemField(String key, String label) {
      UUID existing =
          jdbc
              .queryForList(
                  "SELECT id FROM fields WHERE form_id = ? AND system_key = ?",
                  UUID.class,
                  formId,
                  key)
              .stream()
              .findFirst()
              .orElse(null);
      if (existing != null) {
        return existing;
      }
      UUID id = UUID.randomUUID();
      jdbc.update(
          """
          INSERT INTO fields (
            id, space_id, event_id, form_id, kind, system_key, label, position, required)
          VALUES (?, ?, ?, ?, 'SYSTEM', ?, ?,
            (SELECT coalesce(max(position), -1) + 1 FROM fields WHERE form_id = ?), true)
          """,
          id,
          spaceId,
          eventId,
          formId,
          key,
          label,
          formId);
      return id;
    }

    UUID preset(String key, String type, String config) {
      UUID id = UUID.randomUUID();
      jdbc.update(
          """
          INSERT INTO fields (
            id, space_id, event_id, form_id, kind, label, position, answer_type, required,
            config, preset_key, preset_state)
          VALUES (?, ?, ?, ?, 'CUSTOM', ?,
            (SELECT coalesce(max(position), -1) + 1 FROM fields WHERE form_id = ?),
            ?, false, ?::jsonb, ?, '{"active": true}'::jsonb)
          """,
          id,
          spaceId,
          eventId,
          formId,
          key,
          formId,
          type,
          config,
          key);
      return id;
    }

    void answer(UUID applicationId, UUID fieldId, String value) {
      jdbc.update(
          """
          INSERT INTO answers (id, space_id, event_id, application_id, field_id, value)
          VALUES (?, ?, ?, ?, ?, ?::jsonb)
          """,
          UUID.randomUUID(),
          spaceId,
          eventId,
          applicationId,
          fieldId,
          value);
    }

    /** A participant with one SUBMITTED application, the 이름 answer and the ATTENDANCE answer. */
    UUID participant(String name, String phone, String attendance) {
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
          VALUES (?, ?, ?, ?, 'SUBMITTED', now() + make_interval(secs => ?), ?)
          """,
          applicationId,
          spaceId,
          eventId,
          formId,
          submitted++,
          id);
      answer(applicationId, nameField, "{\"text\":\"" + name + "\"}");
      answer(applicationId, attendanceField, attendance);
      return id;
    }
  }
}
