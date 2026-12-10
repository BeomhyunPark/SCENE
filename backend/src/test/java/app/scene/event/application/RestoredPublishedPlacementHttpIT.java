package app.scene.event.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.common.web.RequestIdFilter;
import app.scene.event.audience.Audience;
import app.scene.event.audience.AudienceType;
import app.scene.event.audience.ParticipantAudience;
import app.scene.support.CheckIns;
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
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers;
import org.springframework.session.web.http.SessionRepositoryFilter;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * A person withdrawn after a publication and brought back, by an operator restore or by applying
 * again, stays unassigned and not a leader in every view of that publication until the next one
 * (DEC-084 §3, #805): the participant group and room cards, member detail, the desk, the operator's
 * published views and the {@code LEADERS} audience. The rule reads the withdraw itself, so it holds
 * when the withdraw found no working-copy assignment to log (moved out or room deleted after the
 * publication). Both paths move the {@code GROUPS} and {@code ROOMS} refresh values, and the next
 * publication tells them nothing unless they were placed again.
 */
@SpringBootTest
@Import({PostgresTestcontainer.class, MovableClock.Config.class})
class RestoredPublishedPlacementHttpIT {

  private static final String OPERATOR_COOKIE = "SCENE_SESSION";
  private static final String PARTICIPANT_COOKIE = "SCENE_PSESSION";
  private static final String CSRF_COOKIE = "XSRF-TOKEN";
  private static final String CSRF_HEADER = "X-XSRF-TOKEN";
  private static final String CSRF = "csrf-token";
  private static final String PIN = "20050315";

  private static final String SCHEDULE =
      "[{\"breakfast\":false,\"lunch\":false,\"dinner\":true,\"worship\":true},"
          + "{\"breakfast\":true,\"lunch\":true,\"dinner\":true,\"worship\":true},"
          + "{\"breakfast\":true,\"lunch\":false,\"dinner\":false,\"worship\":false}]";

  private static final String SETUP =
      "{\"gender\":true,\"middleGroup\":false,\"cell\":false,"
          + "\"attendance\":{\"partial\":true,\"worshipOnly\":true,\"mode\":\"SLOTS\"},\"schedule\":"
          + SCHEDULE
          + ",\"transport\":{\"groupBus\":true,\"worshipShuttle\":false,\"car\":true,"
          + "\"publicTransit\":true,\"support\":false}}";

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;
  @Autowired MovableClock clock;
  @Autowired ParticipantAudience audience;

  MockMvc mvc;

  @BeforeEach
  void mockMvc() {
    // Check-in opens on the first event day (#901): the tests run on 2027-01-22, the event's.
    clock.travelTo(MovableClock.startOf(LocalDate.of(2027, 1, 22)));
    mvc =
        MockMvcBuilders.webAppContextSetup(context)
            .addFilters(
                context.getBean(RequestIdFilter.class),
                context.getBean(SessionRepositoryFilter.class))
            .apply(SecurityMockMvcConfigurers.springSecurity())
            .build();
  }

  /**
   * Operator restore of a leader the operator had already moved out of the working copy before the
   * withdraw, so no group history row was written for the withdraw.
   */
  @AfterEach
  void realClock() {
    clock.reset();
  }

  @Test
  void restoredLeaderIsUnassignedAndNotALeaderUntilTheNextPublication() throws Exception {
    Form form = openForm("복구 owner");
    Person garam = form.submit("가람", 1, full("opt_group"));
    Person narae = form.submit("나래", 2, full("opt_group"));
    Person dasom = form.submit("다솜", 3, full("opt_public"));
    String g1 = createGroup(form, "1조");
    assign(form, change(garam, null, g1), change(narae, null, g1), change(dasom, null, g1));
    ok(form.owner(put(groupPath(form, g1) + "/leaders"), leadersBody(0, narae)));
    publish(form);
    assertThat(audience.viewer(form.spaceId, form.eventId, narae.participantId).leader()).isTrue();

    // Out of the working copy first, then withdrawn: the withdraw has no assignment to log.
    assign(form, change(narae, g1, null));
    ok(form.owner(post(withdrawPath(form, narae)), "{}"));
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM group_assignment_logs WHERE participant_id = ?"
                    + " AND cause = 'WITHDRAWN'",
                Integer.class,
                narae.participantId))
        .isZero();

    long groupsFeed = feed(form, "groups");
    ok(form.owner(post(restorePath(form, narae)), null));
    assertThat(feed(form, "groups")).isEqualTo(groupsFeed + 1);
    Cookie naraeSession = signIn(form, "나래", 2);
    // The withdraw cancelled the arrival check-in and the restore does not bring it back (#915),
    // so the card waits for the check-in (DEC-110) until the desk checks the person in again.
    assertThat(
            json.readTree(ok(get("/api/v1/participant/group").cookie(naraeSession)))
                .get("status")
                .asString())
        .isEqualTo("BEFORE_CHECK_IN");
    CheckIns.arrive(jdbc, form.spaceId, form.eventId, narae.participantId);

    // Participant: the group card, member detail and the LEADERS audience.
    JsonNode card = json.readTree(ok(get("/api/v1/participant/group").cookie(naraeSession)));
    assertThat(card.get("status").asString()).isEqualTo("UNASSIGNED");
    mvc.perform(
            get("/api/v1/participant/group/members/" + garam.participantId).cookie(naraeSession))
        .andExpect(status().isNotFound());
    JsonNode mates = json.readTree(ok(get("/api/v1/participant/group").cookie(garam.session)));
    assertThat(mates.get("group").get("leaders").size()).isZero();
    assertThat(audience.viewer(form.spaceId, form.eventId, narae.participantId).leader()).isFalse();
    assertThat(
            audience.participantIds(form.spaceId, form.eventId, Audience.of(AudienceType.LEADERS)))
        .doesNotContain(narae.participantId);
    ok(
        form.owner(
            post(eventPath(form) + "/notices"),
            "{\"title\":\"조장 모임\",\"body\":\"b\",\"audience\":[{\"type\":\"LEADERS\"}],"
                + "\"publish\":true}"),
        201);
    assertThat(ok(get("/api/v1/participant/notices").cookie(naraeSession))).doesNotContain("조장 모임");
    assertThat(notificationTitles(narae)).doesNotContain("조장 모임");

    // Operator: the published view matches the board.
    JsonNode published = json.readTree(ok(get(groupsPath(form) + "/published").cookie(form.owner)));
    assertThat(ids(published.get("groups").get(0).get("members")))
        .containsExactlyInAnyOrder(garam.id(), dasom.id());
    assertThat(published.get("groups").get(0).get("leaders").size()).isZero();
    assertThat(ids(published.get("unassigned"))).containsExactly(narae.id());

    // Next publication with 나래 still unassigned: 가람 is told, 나래 is not.
    int naraeGroupNotices = groupNotifications(narae);
    ok(
        form.owner(
            put(groupPath(form, g1) + "/leaders"), leadersBody(groupVersion(form, g1), garam)));
    publish(form);
    assertThat(notificationTitles(garam)).contains("조장으로 정해졌어요");
    assertThat(groupNotifications(narae)).isEqualTo(naraeGroupNotices);

    // Placed again: now the publication tells 나래.
    assign(form, change(narae, null, g1));
    publish(form);
    assertThat(groupNotifications(narae)).isEqualTo(naraeGroupNotices + 1);
    assertThat(notificationTitles(narae)).last().isEqualTo("내 조가 정해졌어요");
    JsonNode placed = json.readTree(ok(get("/api/v1/participant/group").cookie(naraeSession)));
    assertThat(placed.get("status").asString()).isEqualTo("ASSIGNED");
    assertThat(placed.get("leader").asBoolean()).isFalse();
  }

  /**
   * Applying again after the room was deleted from the working copy and then withdrawn: the room
   * card, the desk and the operator's published rooms keep the person unassigned, and the next room
   * publication does not tell them their room changed.
   */
  @Test
  void reappliedPersonGetsNoOldRoomBackAndNoStrayNotice() throws Exception {
    Form form = openForm("재신청 owner");
    Person garam = form.submit("가람", 1, full("opt_group"));
    Person narae = form.submit("나래", 2, full("opt_group"));
    String g1 = createGroup(form, "1조");
    assign(form, change(garam, null, g1), change(narae, null, g1));
    publish(form);
    String r1 = createRoom(form, "301호");
    roomAssign(form, roomChange(garam, null, r1), roomChange(narae, null, r1));
    publishRooms(form);

    // The room goes from the working copy, then 나래 withdraws: no room history row for it.
    ok(form.owner(delete(eventPath(form) + "/rooms/" + r1 + "?expectedVersion=0"), null));
    ok(form.owner(post(withdrawPath(form, narae)), "{}"));
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM room_assignment_logs WHERE participant_id = ?"
                    + " AND cause = 'WITHDRAWN'",
                Integer.class,
                narae.participantId))
        .isZero();

    long groupsFeed = feed(form, "groups");
    long roomsFeed = feed(form, "rooms");
    Person back = form.submitAgain("나래", 2, full("opt_group"), PIN, 200);
    assertThat(back.restored).isTrue();
    assertThat(feed(form, "groups")).isEqualTo(groupsFeed + 1);
    assertThat(feed(form, "rooms")).isEqualTo(roomsFeed + 1);

    // Participant cards.
    JsonNode rooms = json.readTree(ok(get("/api/v1/participant/rooms").cookie(back.session)));
    assertThat(rooms.get("status").asString()).isEqualTo("UNASSIGNED");
    assertThat(rooms.get("myRoom").isNull()).isTrue();
    JsonNode garamRooms = json.readTree(ok(get("/api/v1/participant/rooms").cookie(garam.session)));
    assertThat(garamRooms.get("myRoom").get("name").asString()).isEqualTo("301호");
    assertThat(garamRooms.toString()).doesNotContain("나래");
    JsonNode group = json.readTree(ok(get("/api/v1/participant/group").cookie(back.session)));
    assertThat(group.get("status").asString()).isEqualTo("UNASSIGNED");

    // Desk: the check-in result and the roster name no room.
    JsonNode checkIn =
        json.readTree(
            ok(
                form.owner(
                        post(eventPath(form) + "/check-ins"),
                        "{\"mode\":\"MANUAL\",\"participantId\":\"" + narae.participantId + "\"}")
                    .header("Idempotency-Key", "k-" + UUID.randomUUID())));
    assertThat(checkIn.get("room").isNull()).isTrue();
    JsonNode roster =
        json.readTree(ok(get(eventPath(form) + "/check-in-roster").cookie(form.owner)));
    for (JsonNode item : roster.get("items")) {
      if (item.get("participantId").asString().equals(narae.id())) {
        assertThat(item.get("room").isNull()).isTrue();
      }
    }

    // Operator: published rooms.
    JsonNode published =
        json.readTree(ok(get(eventPath(form) + "/rooms/published").cookie(form.owner)));
    assertThat(ids(published.get("rooms").get(0).get("members"))).containsExactly(garam.id());
    assertThat(ids(published.get("unassigned"))).contains(narae.id());

    // Next room publication: 가람 moves and is told; 나래 stays unassigned and is not.
    int naraeRoomNotices = roomNotifications(narae);
    String r2 = createRoom(form, "302호");
    roomAssign(form, roomChange(garam, null, r2));
    publishRooms(form);
    assertThat(notificationTitles(garam)).last().isEqualTo("숙소가 바뀌었어요");
    assertThat(roomNotifications(narae)).isEqualTo(naraeRoomNotices);
    assertThat(notificationTitles(narae)).doesNotContain("숙소 배정이 바뀌었어요");

    // 나래 gets a room again: she had none since the restore, so "정해졌어요" (#805).
    roomAssign(form, roomChange(narae, null, r2));
    publishRooms(form);
    assertThat(notificationTitles(narae)).last().isEqualTo("숙소가 정해졌어요");
  }

  // ---- scenario helpers ----

  private long feed(Form form, String column) {
    Long value =
        jdbc.queryForObject(
            "SELECT coalesce((SELECT "
                + column
                + " FROM participant_feed_versions WHERE event_id = ?), 0)",
            Long.class,
            form.eventId);
    return value == null ? 0 : value;
  }

  private List<String> notificationTitles(Person person) {
    return jdbc.queryForList(
        "SELECT title FROM notifications WHERE recipient_participant_id = ? ORDER BY seq",
        String.class,
        person.participantId);
  }

  /** Group publication notices to the person, merged unread ones counted by their count. */
  private int groupNotifications(Person person) {
    return jdbc.queryForObject(
        "SELECT coalesce(sum(count), 0)::int FROM notifications"
            + " WHERE recipient_participant_id = ? AND kind = 'GROUP_PUBLISHED'",
        Integer.class,
        person.participantId);
  }

  /** Room publication notices to the person, merged unread ones counted by their count. */
  private int roomNotifications(Person person) {
    return jdbc.queryForObject(
        "SELECT coalesce(sum(count), 0)::int FROM notifications"
            + " WHERE recipient_participant_id = ? AND kind = 'ROOM_PUBLISHED'",
        Integer.class,
        person.participantId);
  }

  private Cookie signIn(Form form, String name, int number) throws Exception {
    Cookie cookie =
        mvc.perform(
                post("/api/v1/public/events/" + form.eventId + "/participant-sessions")
                    .cookie(csrf())
                    .header(CSRF_HEADER, CSRF)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        "{\"name\":\""
                            + name
                            + "\",\"phone\":\""
                            + phone(number)
                            + "\",\"birthDate\":\""
                            + PIN
                            + "\"}"))
            .andExpect(status().isNoContent())
            .andReturn()
            .getResponse()
            .getCookie(PARTICIPANT_COOKIE);
    assertThat(cookie).isNotNull();
    return cookie;
  }

  private String createRoom(Form form, String name) throws Exception {
    return json.readTree(
            created(
                form.owner(
                    post(eventPath(form) + "/rooms"),
                    "{\"name\":\""
                        + name
                        + "\",\"locationNote\":null,\"capacity\":null,"
                        + "\"genderOptionId\":null}")))
        .get("room")
        .get("roomId")
        .asString();
  }

  private void roomAssign(Form form, String... changes) throws Exception {
    ok(
        form.owner(
            post(eventPath(form) + "/room-assignments"),
            "{\"changes\":[" + String.join(",", changes) + "]}"));
  }

  private static String roomChange(Person person, String from, String to) {
    return "{\"participantId\":\""
        + person.participantId
        + "\",\"fromRoomId\":"
        + (from == null ? "null" : "\"" + from + "\"")
        + ",\"toRoomId\":"
        + (to == null ? "null" : "\"" + to + "\"")
        + "}";
  }

  private void publishRooms(Form form) throws Exception {
    long version =
        json.readTree(ok(get(eventPath(form) + "/room-board").cookie(form.owner)))
            .get("boardVersion")
            .asLong();
    JsonNode published =
        json.readTree(
            ok(
                form.owner(
                    post(eventPath(form) + "/rooms/publish"),
                    "{\"expectedBoardVersion\":"
                        + version
                        + ",\"confirmUnassigned\":true,\"confirmNotLodging\":true,"
                        + "\"notify\":true}")));
    assertThat(published.get("result").asString()).isEqualTo("PUBLISHED");
  }

  private String ok(MockHttpServletRequestBuilder request, int httpStatus) throws Exception {
    return mvc.perform(request)
        .andExpect(status().is(httpStatus))
        .andReturn()
        .getResponse()
        .getContentAsString();
  }

  // ---- form, people and requests ----

  private final class Form {
    final UUID spaceId;
    final UUID eventId;
    final String formId;
    final Cookie owner;
    final Map<String, String> fieldIds = new LinkedHashMap<>();

    Form(UUID spaceId, UUID eventId, String formId, Cookie owner, JsonNode detail) {
      this.spaceId = spaceId;
      this.eventId = eventId;
      this.formId = formId;
      this.owner = owner;
      for (JsonNode field : detail.get("fields")) {
        JsonNode key =
            field.get("presetKey").isNull() ? field.get("systemKey") : field.get("presetKey");
        if (!key.isNull()) {
          fieldIds.put(key.asString(), field.get("fieldId").asString());
        }
      }
    }

    MockHttpServletRequestBuilder owner(MockHttpServletRequestBuilder request, String body) {
      return write(request, owner, body);
    }

    Person submit(String name, int number, Map<String, String> values) throws Exception {
      return submitAgain(name, number, values, PIN, 201);
    }

    /** Submits through the public form and expects {@code httpStatus}; a person on 200 and 201. */
    Person submitAgain(
        String name, int number, Map<String, String> values, String pin, int httpStatus)
        throws Exception {
      List<String> answers = new ArrayList<>();
      answers.add(text("NAME", name));
      answers.add(text("PHONE", phone(number)));
      answers.add(text("COHORT", "9" + number));
      values.forEach(
          (key, value) ->
              answers.add("{\"fieldId\":\"" + fieldIds.get(key) + "\",\"value\":" + value + "}"));
      if (fieldIds.containsKey("CONSENT")) {
        answers.add("{\"fieldId\":\"" + fieldIds.get("CONSENT") + "\",\"value\":{\"value\":true}}");
      }
      MockHttpServletResponse response =
          mvc.perform(
                  post("/api/v1/public/events/" + eventId + "/forms/" + formId + "/applications")
                      .cookie(csrf())
                      .header(CSRF_HEADER, CSRF)
                      .contentType(MediaType.APPLICATION_JSON)
                      .content(
                          "{\"birthDate\":\""
                              + pin
                              + "\",\"answers\":["
                              + String.join(",", answers)
                              + "]}"))
              .andExpect(status().is(httpStatus))
              .andReturn()
              .getResponse();
      if (httpStatus >= 300) {
        return null;
      }
      JsonNode body = json.readTree(response.getContentAsString());
      Cookie session = response.getCookie(PARTICIPANT_COOKIE);
      assertThat(session).isNotNull();
      UUID participantId = UUID.fromString(body.get("participantId").asString());
      // Arrived: these scenarios are about what a participant who may see their group and room
      // sees (DEC-110). Withdraw and restore leave the check-in row alone.
      CheckIns.arrive(jdbc, spaceId, eventId, participantId);
      return new Person(
          participantId,
          body.get("applicationId").asString(),
          body.get("restored").asBoolean(),
          session);
    }

    private String text(String key, String value) {
      return "{\"fieldId\":\"" + fieldIds.get(key) + "\",\"text\":\"" + value + "\"}";
    }
  }

  private record Person(
      UUID participantId, String applicationId, boolean restored, Cookie session) {
    String id() {
      return participantId.toString();
    }
  }

  private static String phone(int number) {
    return "010-8484-000" + number;
  }

  private static Map<String, String> full(String transport) {
    Map<String, String> values = new LinkedHashMap<>();
    values.put("GENDER", opt("opt_female"));
    values.put("ATTENDANCE", opt("opt_full"));
    values.put("TRANSPORT_IN", opt(transport));
    values.put("TRANSPORT_OUT", opt("opt_group"));
    return values;
  }

  private static String opt(String id) {
    return "{\"optionId\":\"" + id + "\"}";
  }

  private Form openForm(String ownerName) throws Exception {
    UUID spaceId = UUID.randomUUID();
    jdbc.update("INSERT INTO spaces (id, name) VALUES (?, ?)", spaceId, "Home " + ownerName);
    UUID ownerId = user(ownerName);
    member(spaceId, ownerId, "OWNER");
    Cookie owner = login(ownerId);
    UUID eventId =
        UUID.fromString(
            json.readTree(
                    created(
                        write(
                            post("/api/v1/operator/spaces/" + spaceId + "/events"),
                            owner,
                            "{\"name\":\"겨울 수련회\"}")))
                .get("eventId")
                .asString());
    jdbc.update(
        "UPDATE events SET start_date = ?, end_date = ? WHERE id = ?",
        LocalDate.of(2027, 1, 22),
        LocalDate.of(2027, 1, 24),
        eventId);
    String forms = "/api/v1/operator/events/" + eventId + "/forms";
    String formId =
        json.readTree(created(write(post(forms), owner, "{}"))).get("formId").asString();
    ok(write(put(forms + "/" + formId + "/setup"), owner, SETUP));
    ok(write(patch(forms + "/" + formId), owner, "{\"acceptingApplications\":true}"));
    // These cases check people in, which needs an ACTIVE event; opening no longer starts it
    // (DEC-111), so the event is put where the old activate left it.
    jdbc.update(
        "UPDATE events SET lifecycle_status = 'ACTIVE', lifecycle_version = 1 WHERE id = ?",
        eventId);
    JsonNode detail = json.readTree(ok(get(forms + "/" + formId).cookie(owner)));
    return new Form(spaceId, eventId, formId, owner, detail);
  }

  private String createGroup(Form form, String name) throws Exception {
    return json.readTree(created(form.owner(post(groupsPath(form)), "{\"name\":\"" + name + "\"}")))
        .get("group")
        .get("groupId")
        .asString();
  }

  private void assign(Form form, String... changes) throws Exception {
    ok(
        form.owner(
            post(eventPath(form) + "/group-assignments"),
            "{\"changes\":[" + String.join(",", changes) + "]}"));
  }

  private static String change(Person person, String from, String to) {
    return "{\"participantId\":\""
        + person.participantId
        + "\",\"fromGroupId\":"
        + (from == null ? "null" : "\"" + from + "\"")
        + ",\"toGroupId\":"
        + (to == null ? "null" : "\"" + to + "\"")
        + "}";
  }

  private static String leadersBody(int version, Person person) {
    return "{\"expectedVersion\":"
        + version
        + ",\"participantIds\":[\""
        + person.participantId
        + "\"]}";
  }

  private void publish(Form form) throws Exception {
    long version = board(form).get("boardVersion").asLong();
    ok(
        form.owner(
            post(groupsPath(form) + "/publish"),
            "{\"expectedBoardVersion\":" + version + ",\"confirmUnassigned\":true}"));
  }

  private JsonNode board(Form form) throws Exception {
    return json.readTree(ok(get(eventPath(form) + "/group-board").cookie(form.owner)));
  }

  private int groupVersion(Form form, String groupId) throws Exception {
    for (JsonNode group : board(form).get("groups")) {
      if (group.get("groupId").asString().equals(groupId)) {
        return group.get("version").asInt();
      }
    }
    throw new AssertionError("group is missing");
  }

  private static List<String> ids(JsonNode list) {
    List<String> ids = new ArrayList<>();
    for (JsonNode item : list) {
      ids.add(item.get("participantId").asString());
    }
    return ids;
  }

  private static String eventPath(Form form) {
    return "/api/v1/operator/events/" + form.eventId;
  }

  private static String groupsPath(Form form) {
    return eventPath(form) + "/groups";
  }

  private static String groupPath(Form form, String groupId) {
    return groupsPath(form) + "/" + groupId;
  }

  private static String applicationPath(Form form, Person person) {
    return eventPath(form) + "/applications/" + person.applicationId;
  }

  private static String withdrawPath(Form form, Person person) {
    return applicationPath(form, person) + "/withdraw";
  }

  private static String restorePath(Form form, Person person) {
    return applicationPath(form, person) + "/restore";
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
        .getContentAsString();
  }

  private String created(MockHttpServletRequestBuilder request) throws Exception {
    return mvc.perform(request)
        .andExpect(status().isCreated())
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

  private UUID user(String name) {
    UUID id = UUID.randomUUID();
    jdbc.update("INSERT INTO users (id, display_name) VALUES (?, ?)", id, name);
    return id;
  }

  private void member(UUID spaceId, UUID userId, String role) {
    jdbc.update(
        "INSERT INTO members (space_id, user_id, role) VALUES (?, ?, ?)", spaceId, userId, role);
  }
}
