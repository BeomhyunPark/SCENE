package app.scene.event.notice;

import static app.scene.event.notice.NoticeFixture.write;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.event.notice.NoticeFixture.Person;
import app.scene.event.notice.NoticeFixture.World;
import app.scene.support.CheckIns;
import app.scene.support.PostgresTestcontainer;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * DEC-110: a participant sees their own group and room only after the arrival check-in. A leader in
 * the latest group publication sees their group early, never the room. The server gates the
 * participant group, member detail and room reads, and the publication notifications; schedule,
 * notices and the arrival QR stay open. Lives next to the inbox tests to share {@link
 * NoticeFixture}.
 */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class CheckInRevealHttpIT {

  private static final String MY_GROUP = "/api/v1/participant/group";
  private static final String MY_ROOMS = "/api/v1/participant/rooms";
  private static final String GROUP_PUBLISHED = "GROUP_PUBLISHED";
  private static final String ROOM_PUBLISHED = "ROOM_PUBLISHED";

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;

  NoticeFixture f;
  MockMvc mvc;

  @BeforeEach
  void setUp() {
    f = new NoticeFixture(context, jdbc, json);
    mvc = f.mvc;
  }

  @Test
  void beforeCheckInOnlyTheLeaderSeesTheGroupAndNobodySeesTheRoom() throws Exception {
    World w = f.world();
    Person leader = w.participant("김조장", "010-8100-0001", false);
    Person member = w.participant("이조원", "010-8100-0002", false);
    w.publishGroup(leader, member);
    String groupName = w.board().get("groups").get(0).get("name").asString();
    String room = createRoom(w, "301호", "본관 3층");
    assignRooms(w, room, leader, member);
    publishRooms(w);

    // An ordinary member: status only, nothing of the group or room.
    JsonNode group = f.read(MY_GROUP, member.session());
    assertThat(group.get("status").asString()).isEqualTo("BEFORE_CHECK_IN");
    assertThat(group.get("publishedAt").isNull()).isTrue();
    assertThat(group.get("group").isNull()).isTrue();
    assertThat(group.get("members").isNull()).isTrue();
    assertThat(group.toString()).doesNotContain(groupName, "김조장");
    JsonNode rooms = f.read(MY_ROOMS, member.session());
    assertThat(rooms.get("status").asString()).isEqualTo("BEFORE_CHECK_IN");
    assertThat(rooms.get("myRoom").isNull()).isTrue();
    assertThat(rooms.get("rooms").isNull()).isTrue();
    assertThat(rooms.toString()).doesNotContain("301호", "본관", "김조장");

    // The leader: their group, members and member detail, but no room anywhere.
    JsonNode lead = f.read(MY_GROUP, leader.session());
    assertThat(lead.get("status").asString()).isEqualTo("ASSIGNED");
    assertThat(lead.get("group").get("name").asString()).isEqualTo(groupName);
    assertThat(lead.get("leaderView").get("members").size()).isEqualTo(2);
    for (JsonNode item : lead.get("leaderView").get("members")) {
      assertThat(item.get("room").isNull()).isTrue();
    }
    JsonNode detail = f.read(MY_GROUP + "/members/" + member.id(), leader.session());
    assertThat(detail.get("name").asString()).isEqualTo("이조원");
    assertThat(detail.get("room").isNull()).isTrue();
    assertThat(f.read(MY_ROOMS, leader.session()).get("status").asString())
        .isEqualTo("BEFORE_CHECK_IN");

    // Notifications: the leader hears of the group, nobody of the room.
    assertThat(w.notificationsFor(leader.id(), GROUP_PUBLISHED)).isEqualTo(1);
    assertThat(w.notificationsFor(member.id(), GROUP_PUBLISHED)).isZero();
    assertThat(w.notificationsFor(leader.id(), ROOM_PUBLISHED)).isZero();
    assertThat(w.notificationsFor(member.id(), ROOM_PUBLISHED)).isZero();

    // What stays open before arrival: the QR, schedule and notices.
    assertThat(f.read("/api/v1/participant/check-in", member.session()).get("status").asString())
        .isEqualTo("AVAILABLE");
    f.read("/api/v1/participant/schedule", member.session());
    f.read("/api/v1/participant/notices", member.session());
  }

  @Test
  void checkInOpensGroupAndRoomAndCancelHidesThemAgain() throws Exception {
    World w = f.world();
    Person leader = w.participant("김조장", "010-8200-0001", false);
    Person member = w.participant("이조원", "010-8200-0002", false);
    w.publishGroup(leader, member);
    String groupName = w.board().get("groups").get(0).get("name").asString();
    String room = createRoom(w, "302호", null);
    assignRooms(w, room, leader, member);
    publishRooms(w);
    long checkInValue =
        f.read("/api/v1/participant/updates", member.session()).get("checkIn").asLong();

    String checkInId = checkIn(w, member);
    assertThat(f.read("/api/v1/participant/updates", member.session()).get("checkIn").asLong())
        .isNotEqualTo(checkInValue);
    JsonNode group = f.read(MY_GROUP, member.session());
    assertThat(group.get("status").asString()).isEqualTo("ASSIGNED");
    assertThat(group.get("group").get("name").asString()).isEqualTo(groupName);
    JsonNode rooms = f.read(MY_ROOMS, member.session());
    assertThat(rooms.get("status").asString()).isEqualTo("ASSIGNED");
    assertThat(rooms.get("myRoom").get("name").asString()).isEqualTo("302호");

    // The leader's own arrival opens the rooms in their member list and detail.
    checkIn(w, leader);
    for (JsonNode item : f.read(MY_GROUP, leader.session()).get("leaderView").get("members")) {
      assertThat(item.get("room").get("name").asString()).isEqualTo("302호");
    }
    assertThat(
            f.read(MY_GROUP + "/members/" + member.id(), leader.session())
                .get("room")
                .get("name")
                .asString())
        .isEqualTo("302호");

    // An operator's cancel hides both again.
    cancel(w, checkInId);
    assertThat(f.read(MY_GROUP, member.session()).get("status").asString())
        .isEqualTo("BEFORE_CHECK_IN");
    assertThat(f.read(MY_ROOMS, member.session()).get("status").asString())
        .isEqualTo("BEFORE_CHECK_IN");
  }

  @Test
  void republishingTellsOnlyPeopleWhoMaySeeTheChange() throws Exception {
    World w = f.world();
    Person leader = w.participant("김조장", "010-8300-0001", false);
    Person arrived = w.participant("이도착", "010-8300-0002", true);
    Person away = w.participant("박미도착", "010-8300-0003", false);
    w.publishGroup(leader, arrived, away);
    assertThat(w.notificationsFor(leader.id(), GROUP_PUBLISHED)).isEqualTo(1);
    assertThat(w.notificationsFor(arrived.id(), GROUP_PUBLISHED)).isEqualTo(1);
    assertThat(w.notificationsFor(away.id(), GROUP_PUBLISHED)).isZero();
    String room = createRoom(w, "303호", null);
    assignRooms(w, room, leader, arrived, away);
    publishRooms(w);
    assertThat(w.notificationsFor(arrived.id(), ROOM_PUBLISHED)).isEqualTo(1);
    assertThat(w.notificationsFor(leader.id(), ROOM_PUBLISHED)).isZero();
    assertThat(w.notificationsFor(away.id(), ROOM_PUBLISHED)).isZero();

    // Both members move to a new group; the leader loses the mark. Only the arrived member hears;
    // the former leader has not arrived and no longer sees the group.
    String first = w.firstGroupId();
    String second = newGroup(w, "둘째 조");
    w.assign(arrived.id(), first, second);
    w.assign(away.id(), first, second);
    w.setLeader(first);
    w.publishGroups();
    assertThat(w.notificationsFor(arrived.id(), GROUP_PUBLISHED)).isEqualTo(2);
    assertThat(w.notificationsFor(away.id(), GROUP_PUBLISHED)).isZero();
    assertThat(w.notificationsFor(leader.id(), GROUP_PUBLISHED)).isEqualTo(1);
    assertThat(f.read(MY_GROUP, leader.session()).get("status").asString())
        .isEqualTo("BEFORE_CHECK_IN");
  }

  // ---- requests ----

  private String createRoom(World w, String name, String note) throws Exception {
    String body =
        "{\"name\":\""
            + name
            + "\",\"locationNote\":"
            + (note == null ? "null" : "\"" + note + "\"")
            + ",\"capacity\":null,\"genderOptionId\":null}";
    return json.readTree(send(write(post(w.path("/rooms")), w.owner.session()).content(body), 201))
        .get("room")
        .get("roomId")
        .asString();
  }

  private void assignRooms(World w, String roomId, Person... people) throws Exception {
    StringBuilder changes = new StringBuilder();
    for (Person person : people) {
      changes
          .append(changes.isEmpty() ? "" : ",")
          .append("{\"participantId\":\"")
          .append(person.id())
          .append("\",\"fromRoomId\":null,\"toRoomId\":\"")
          .append(roomId)
          .append("\"}");
    }
    send(
        write(post(w.path("/room-assignments")), w.owner.session())
            .content("{\"changes\":[" + changes + "]}"),
        200);
  }

  private void publishRooms(World w) throws Exception {
    long version = f.read(w.path("/room-board"), w.owner.session()).get("boardVersion").asLong();
    send(
        write(post(w.path("/rooms/publish")), w.owner.session())
            .content(
                "{\"expectedBoardVersion\":"
                    + version
                    + ",\"confirmUnassigned\":true,\"confirmNotLodging\":true,\"notify\":true}"),
        200);
  }

  private String newGroup(World w, String name) throws Exception {
    return json.readTree(
            send(
                write(post(w.path("/groups")), w.owner.session())
                    .content("{\"name\":\"" + name + "\"}"),
                201))
        .get("group")
        .get("groupId")
        .asString();
  }

  /** Manual check-in by the owner, as the desk does it. */
  private String checkIn(World w, Person person) throws Exception {
    CheckIns.dayReached(jdbc, w.eventId);
    return json.readTree(
            send(
                write(post(w.path("/check-ins")), w.owner.session())
                    .header("Idempotency-Key", UUID.randomUUID().toString())
                    .content("{\"mode\":\"MANUAL\",\"participantId\":\"" + person.id() + "\"}"),
                200))
        .get("checkIn")
        .get("checkInId")
        .asString();
  }

  private void cancel(World w, String checkInId) throws Exception {
    send(
        write(post(w.path("/check-ins/" + checkInId + "/cancel")), w.owner.session())
            .header("Idempotency-Key", UUID.randomUUID().toString())
            .content("{}"),
        200);
  }

  private String send(MockHttpServletRequestBuilder request, int expected) throws Exception {
    return mvc.perform(request)
        .andExpect(status().is(expected))
        .andReturn()
        .getResponse()
        .getContentAsString();
  }
}
