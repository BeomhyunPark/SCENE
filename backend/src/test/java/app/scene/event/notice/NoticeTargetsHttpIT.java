package app.scene.event.notice;

import static app.scene.event.notice.NoticeFixture.PARTICIPANT_NOTICES;
import static app.scene.event.notice.NoticeFixture.write;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.event.notice.NoticeFixture.Operator;
import app.scene.event.notice.NoticeFixture.Person;
import app.scene.event.notice.NoticeFixture.World;
import app.scene.support.PostgresTestcontainer;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** 받는 사람 골라 공지 and 안 읽은 사람에게 다시 알리기 (DEC-178). */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class NoticeTargetsHttpIT {

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;

  NoticeFixture f;

  @BeforeEach
  void setUp() {
    f = new NoticeFixture(context, jdbc, json);
  }

  @Test
  void aNoticeForOneRideReachesItsPeopleAndFollowsTheNextPublication() throws Exception {
    World w = world();
    Person a = w.participant("가", "010-6800-0001");
    Person b = w.participant("나", "010-6800-0002");
    String first = ride(w, "OUTBOUND", "1호차");
    String third = ride(w, "OUTBOUND", "3호차");
    String back = ride(w, "RETURN", "1호차");
    seat(w, "OUTBOUND", a, null, third);
    seat(w, "OUTBOUND", b, null, first);
    publishRides(w);

    JsonNode options = f.read(w.notices("/audience-options"), w.owner.session());
    assertThat(options.get("rides").size()).isEqualTo(3);
    assertThat(texts(options.get("rides"), "leg"))
        .containsExactly("OUTBOUND", "OUTBOUND", "RETURN");
    assertThat(texts(options.get("rides").get(1).get("memberIds")))
        .containsExactly(a.id().toString());

    JsonNode written = publish(w, w.owner, "3호차 타는 곳", picks("RIDE", third));
    assertThat(written.get("notifiedCount").asInt()).isEqualTo(1);
    JsonNode notice = written.get("notice");
    assertThat(notice.get("audience").get(0).get("targets").get(0).get("name").asString())
        .isEqualTo("3호차");
    assertThat(titles(a)).containsExactly("3호차 타는 곳");
    assertThat(titles(b)).isEmpty();
    detail(b, id(written)).andExpect(status().isNotFound());
    // What the participant reads never says who else it is for.
    detail(a, id(written))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.audience").doesNotExist())
        .andExpect(jsonPath("$.leadersOnly").value(false));

    // 나 moves in and 가 out: before the publication nothing changes, after it both do.
    seat(w, "OUTBOUND", a, third, first);
    seat(w, "OUTBOUND", b, first, third);
    assertThat(titles(a)).containsExactly("3호차 타는 곳");
    publishRides(w);
    assertThat(titles(a)).isEmpty();
    assertThat(titles(b)).containsExactly("3호차 타는 곳");
    // 가 left, and 나 never got a notification, so nobody is in the count.
    assertThat(reads(w, w.owner, id(written))).isEqualTo("0/0");

    // Both ways of a trip share names: the leg tells them apart.
    JsonNode both = publish(w, w.owner, "올 때", picks("RIDE", back));
    assertThat(
            both.get("notice").get("audience").get(0).get("targets").get(0).get("leg").asString())
        .isEqualTo("RETURN");
  }

  @Test
  void picksAreAUnionAndEachPersonIsNotifiedOnce() throws Exception {
    World w = world();
    Person leader = w.participant("조장", "010-6810-0001");
    Person member = w.participant("조원", "010-6810-0002");
    Person roomed = w.participant("방", "010-6810-0003");
    Person outside = w.participant("밖", "010-6810-0004");
    w.publishGroup(leader, member);
    String group = w.firstGroupId();
    String room = room(w, "201호");
    lodge(w, member, room);
    lodge(w, roomed, room);
    publishRooms(w);

    String audience =
        "[{\"type\":\"GROUP\",\"ids\":[\""
            + group
            + "\"]},{\"type\":\"ROOM\",\"ids\":[\""
            + room
            + "\"]}]";
    JsonNode written = publish(w, w.owner, "저녁 모임", audience);
    assertThat(written.get("notifiedCount").asInt()).isEqualTo(3);
    for (Person person : List.of(leader, member, roomed)) {
      assertThat(titles(person)).containsExactly("저녁 모임");
      assertThat(w.notificationsFor(person.id(), "NOTICE_PUBLISHED")).isEqualTo(1);
    }
    assertThat(titles(outside)).isEmpty();
    assertThat(reads(w, w.owner, id(written))).isEqualTo("0/3");
  }

  @Test
  void unpaidNeedsFinanceReadAndLeavesWithThePayment() throws Exception {
    World w = world();
    Person paid = w.participant("냄", "010-6820-0001");
    Person owes = w.participant("안 냄", "010-6820-0002");
    Person free = w.participant("면제", "010-6820-0003");
    ok(
        write(put(w.path("/fees/settings")), w.owner.session())
            .content("{\"amount\":80000,\"expectedVersion\":0}"));
    fee(w, paid, "\"paid\":true", 0);
    fee(w, free, "\"customAmount\":0", 0);

    Operator staff = w.operator("STAFF");
    grant(w, staff, "NOTICE_WRITE", "GRANT");
    grant(w, staff, "FINANCE_READ", "REVOKE");
    assertThat(texts(f.read(w.notices("/audience-options"), w.owner.session()).get("unpaidIds")))
        .containsExactly(owes.id().toString());
    assertThat(f.read(w.notices("/audience-options"), staff.session()).get("unpaidIds").isNull())
        .isTrue();
    create(w, staff, "회비", "[{\"type\":\"UNPAID\"}]").andExpect(status().isForbidden());

    JsonNode written = publish(w, w.owner, "회비 안내", "[{\"type\":\"UNPAID\"}]");
    assertThat(written.get("notifiedCount").asInt()).isEqualTo(1);
    assertThat(titles(owes)).containsExactly("회비 안내");
    assertThat(titles(paid)).isEmpty();
    assertThat(titles(free)).isEmpty();

    // The count is how many have not paid, so it is hidden from them, and so is the reminder.
    assertThat(reads(w, w.owner, id(written))).isEqualTo("0/1");
    assertThat(reads(w, staff, id(written))).isEqualTo("null");
    remind(w, staff, id(written)).andExpect(status().isForbidden());
    // They may still fix the text without touching who gets it.
    w.patch(staff, id(written), "{\"expectedVersion\":1,\"body\":\"고친 본문\"}")
        .andExpect(status().isOk());

    fee(w, owes, "\"paid\":true", 0);
    assertThat(titles(owes)).isEmpty();
    assertThat(reads(w, w.owner, id(written))).isEqualTo("0/0");
  }

  @Test
  void remindingReachesOnlyThoseWhoHaveNotRead() throws Exception {
    World w = world();
    Person a = w.participant("가", "010-6830-0001");
    Person b = w.participant("나", "010-6830-0002");
    String noticeId = id(publish(w, w.owner, "집합 장소", "[{\"type\":\"ALL\"}]"));
    open(a, noticeId);

    JsonNode reminded = json.readTree(body(remind(w, w.owner, noticeId)));
    assertThat(reminded.get("notifiedCount").asInt()).isEqualTo(1);
    // 나's unread row was merged into a new one (Notifications "Making"); 가's was left alone.
    assertThat(timesNotified(a)).isEqualTo(1);
    assertThat(timesNotified(b)).isEqualTo(2);
    // The notice itself did not change.
    assertThat(reminded.get("notice").get("version").asInt()).isEqualTo(1);
    assertThat(reminded.get("notice").get("editedAt").isNull()).isTrue();
    assertThat(reads(w, w.owner, noticeId)).isEqualTo("1/2");
    assertThat(audits(w, "NOTICE_REMINDED")).isEqualTo(1);

    // Everyone has read it: nothing is sent and nothing is written.
    open(b, noticeId);
    assertThat(json.readTree(body(remind(w, w.owner, noticeId))).get("notifiedCount").asInt())
        .isZero();
    assertThat(audits(w, "NOTICE_REMINDED")).isEqualTo(1);

    String draft = id(json.readTree(body(create(w, w.owner, "초안", "[{\"type\":\"ALL\"}]", false))));
    remind(w, w.owner, draft).andExpect(status().isConflict());
    remind(w, w.operator("STAFF"), noticeId).andExpect(status().isForbidden());
  }

  /** DEC-130: a guardian has one home for the children of one Kakao account. */
  @Test
  void aGuardianSeesAndReadsTheNoticeOfEitherChild() throws Exception {
    World w = world();
    Person first = w.participant("김첫째", "010-6840-0001");
    Person second = w.participant("김둘째", "010-6840-0001");
    jdbc.update(
        "UPDATE participants SET kakao_user_id = 'family-9', birth_date_hash = NULL"
            + " WHERE id IN (?, ?)",
        first.id(),
        second.id());
    String third = ride(w, "OUTBOUND", "3호차");
    seat(w, "OUTBOUND", second, null, third);
    publishRides(w);

    String noticeId = id(publish(w, w.owner, "3호차 타는 곳", picks("RIDE", third)));
    JsonNode item = f.list(first).get("items").get(0);
    assertThat(item.get("title").asString()).isEqualTo("3호차 타는 곳");
    assertThat(item.get("unread").asBoolean()).isTrue();
    open(first, noticeId);
    assertThat(f.list(first).get("items").get(0).get("unread").asBoolean()).isFalse();
    assertThat(reads(w, w.owner, noticeId)).isEqualTo("1/1");
  }

  @Test
  void unknownTargetsAreRefusedAndAStoredOneStays() throws Exception {
    World w = world();
    Person a = w.participant("가", "010-6850-0001");
    create(w, w.owner, "없는 차", picks("RIDE", UUID.randomUUID().toString()))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors[0].field").value("audience"));

    String third = ride(w, "OUTBOUND", "3호차");
    seat(w, "OUTBOUND", a, null, third);
    // Not published yet: nobody is told a ride nobody can see.
    create(w, w.owner, "아직", picks("RIDE", third)).andExpect(status().isBadRequest());
    publishRides(w);
    String noticeId = id(publish(w, w.owner, "3호차", picks("RIDE", third)));

    // Another event's ride is unknown here.
    World other = world();
    String foreign = ride(other, "OUTBOUND", "3호차");
    publishRides(other);
    create(w, w.owner, "남의 차", picks("RIDE", foreign)).andExpect(status().isBadRequest());

    // The ride goes away: its name does too, and the text can still be edited.
    jdbc.update("DELETE FROM ride_assignments WHERE event_id = ?", w.eventId);
    jdbc.update("DELETE FROM rides WHERE event_id = ?", w.eventId);
    ride(w, "OUTBOUND", "4호차");
    publishRides(w);
    JsonNode notice = f.read(w.notices("/" + noticeId), w.owner.session());
    assertThat(notice.get("audience").get(0).get("targets").get(0).get("name").isNull()).isTrue();
    w.patch(w.owner, noticeId, "{\"expectedVersion\":1,\"title\":\"고친 제목\"}")
        .andExpect(status().isOk());
    assertThat(titles(a)).isEmpty();
  }

  // ---------------------------------------------------------------- helpers

  private World world() throws Exception {
    World w = f.world();
    for (String feature : List.of("groups", "rides", "rooms", "fees")) {
      ok(write(put(w.path("/features/" + feature)), w.owner.session()));
    }
    return w;
  }

  private String ride(World w, String leg, String name) throws Exception {
    return json.readTree(
            created(
                write(post(w.path("/rides")), w.owner.session())
                    .content(
                        "{\"leg\":\""
                            + leg
                            + "\",\"kind\":\"VEHICLE\",\"name\":\""
                            + name
                            + "\",\"capacity\":40}")))
        .get("ride")
        .get("rideId")
        .asString();
  }

  private void seat(World w, String leg, Person person, String from, String to) throws Exception {
    ok(
        write(post(w.path("/ride-assignments")), w.owner.session())
            .content(
                "{\"leg\":\""
                    + leg
                    + "\",\"kind\":\"VEHICLE\",\"changes\":[{\"participantId\":\""
                    + person.id()
                    + "\",\"fromRideId\":"
                    + quoted(from)
                    + ",\"toRideId\":"
                    + quoted(to)
                    + "}]}"));
  }

  private void publishRides(World w) throws Exception {
    publishBoard(w, "/ride-board", "/rides/publish", "");
  }

  private String room(World w, String name) throws Exception {
    return json.readTree(
            created(
                write(post(w.path("/rooms")), w.owner.session())
                    .content("{\"name\":\"" + name + "\",\"capacity\":8}")))
        .get("room")
        .get("roomId")
        .asString();
  }

  private void lodge(World w, Person person, String roomId) throws Exception {
    ok(
        write(post(w.path("/room-assignments")), w.owner.session())
            .content(
                "{\"changes\":[{\"participantId\":\""
                    + person.id()
                    + "\",\"fromRoomId\":null,\"toRoomId\":\""
                    + roomId
                    + "\"}]}"));
  }

  private void publishRooms(World w) throws Exception {
    publishBoard(w, "/room-board", "/rooms/publish", ",\"confirmNotLodging\":true");
  }

  private void publishBoard(World w, String board, String publish, String extra) throws Exception {
    long version = f.read(w.path(board), w.owner.session()).get("boardVersion").asLong();
    ok(
        write(post(w.path(publish)), w.owner.session())
            .content(
                "{\"expectedBoardVersion\":"
                    + version
                    + ",\"confirmUnassigned\":true"
                    + extra
                    + "}"));
  }

  private void fee(World w, Person person, String change, int version) throws Exception {
    ok(
        write(patch(w.path("/fees/people/" + person.id())), w.owner.session())
            .content("{" + change + ",\"expectedVersion\":" + version + "}"));
  }

  private void grant(World w, Operator operator, String permission, String effect) {
    jdbc.update(
        """
        INSERT INTO event_user_permissions (
          space_id, event_id, user_id, permission, effect, granted_by, granted_at)
        VALUES (?, ?, ?, ?, ?, ?, now())
        """,
        w.spaceId,
        w.eventId,
        operator.id(),
        permission,
        effect,
        w.owner.id());
  }

  private static String picks(String type, String id) {
    return "[{\"type\":\"" + type + "\",\"ids\":[\"" + id + "\"]}]";
  }

  private ResultActions create(World w, Operator by, String title, String audience)
      throws Exception {
    return create(w, by, title, audience, true);
  }

  private ResultActions create(World w, Operator by, String title, String audience, boolean publish)
      throws Exception {
    return f.mvc.perform(
        write(post(w.notices("")), by.session())
            .content(
                "{\"title\":\""
                    + title
                    + "\",\"body\":\"본문\",\"audience\":"
                    + audience
                    + ",\"publish\":"
                    + publish
                    + "}"));
  }

  private JsonNode publish(World w, Operator by, String title, String audience) throws Exception {
    return json.readTree(body(create(w, by, title, audience).andExpect(status().isCreated())));
  }

  private ResultActions remind(World w, Operator by, String noticeId) throws Exception {
    return f.mvc.perform(write(post(w.notices("/" + noticeId + "/remind")), by.session()));
  }

  private ResultActions detail(Person person, String noticeId) throws Exception {
    return f.mvc.perform(get(PARTICIPANT_NOTICES + "/" + noticeId).cookie(person.session()));
  }

  /** What the participant screen does when the notice detail opens. */
  private void open(Person person, String noticeId) throws Exception {
    detail(person, noticeId).andExpect(status().isOk());
    ok(
        write(post("/api/v1/participant/notifications/read"), person.session())
            .content("{\"target\":{\"type\":\"NOTICE\",\"id\":\"" + noticeId + "\"}}"));
  }

  private String reads(World w, Operator by, String noticeId) throws Exception {
    JsonNode reads = f.read(w.notices("/" + noticeId), by.session()).get("reads");
    return reads.isNull() ? "null" : reads.get("read").asInt() + "/" + reads.get("total").asInt();
  }

  private int timesNotified(Person person) {
    return jdbc.queryForObject(
        "SELECT sum(count) FROM notifications WHERE recipient_participant_id = ?",
        Integer.class,
        person.id());
  }

  private int audits(World w, String action) {
    return jdbc.queryForObject(
        "SELECT count(*) FROM audit_logs WHERE event_id = ? AND action = ?",
        Integer.class,
        w.eventId,
        action);
  }

  private List<String> titles(Person person) throws Exception {
    return texts(f.list(person).get("items"), "title");
  }

  private static String id(JsonNode written) {
    return written.get("notice").get("noticeId").asString();
  }

  private static List<String> texts(JsonNode list, String key) {
    List<String> out = new ArrayList<>();
    list.forEach(item -> out.add(item.get(key).asString()));
    return out;
  }

  private static List<String> texts(JsonNode list) {
    List<String> out = new ArrayList<>();
    list.forEach(item -> out.add(item.asString()));
    return out;
  }

  private static String quoted(String id) {
    return id == null ? "null" : "\"" + id + "\"";
  }

  private String ok(
      org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder request)
      throws Exception {
    return body(f.mvc.perform(request).andExpect(status().isOk()));
  }

  private String created(
      org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder request)
      throws Exception {
    return body(f.mvc.perform(request).andExpect(status().isCreated()));
  }

  private static String body(ResultActions result) throws Exception {
    return result.andReturn().getResponse().getContentAsString();
  }
}
