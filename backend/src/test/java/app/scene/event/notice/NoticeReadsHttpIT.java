package app.scene.event.notice;

import static app.scene.event.notice.NoticeFixture.PARTICIPANT_NOTICES;
import static app.scene.event.notice.NoticeFixture.write;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.event.notice.NoticeFixture.Person;
import app.scene.event.notice.NoticeFixture.World;
import app.scene.support.PostgresTestcontainer;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** D6 "읽음 M/N" on the operator notice object (DEC-082 Follow-up 2026-12-03, #552). */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class NoticeReadsHttpIT {

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;

  NoticeFixture f;

  @BeforeEach
  void setUp() {
    f = new NoticeFixture(context, jdbc, json);
  }

  private static String id(JsonNode written) {
    return written.get("notice").get("noticeId").asString();
  }

  private JsonNode reads(World w, String noticeId) throws Exception {
    return f.read(w.notices("/" + noticeId), w.owner.session()).get("reads");
  }

  private static String text(JsonNode reads) {
    return reads.isNull() ? "null" : reads.get("read").asInt() + "/" + reads.get("total").asInt();
  }

  /** What the participant screen does when the notice detail opens. */
  private void open(Person person, String noticeId) throws Exception {
    f.read(PARTICIPANT_NOTICES + "/" + noticeId, person.session());
    f.mvc
        .perform(
            write(post("/api/v1/participant/notifications/read"), person.session())
                .content("{\"target\":{\"type\":\"NOTICE\",\"id\":\"" + noticeId + "\"}}"))
        .andExpect(status().isOk());
  }

  private int notificationRows() {
    Integer rows = jdbc.queryForObject("SELECT count(*) FROM notifications", Integer.class);
    return rows == null ? 0 : rows;
  }

  @Test
  void openingTheDetailCountsAndReNotifyingCountsAgain() throws Exception {
    World w = f.world();
    Person a = w.participant("가", "010-6100-0001");
    Person b = w.participant("나", "010-6100-0002");
    Person c = w.participant("다", "010-6100-0003");

    JsonNode written = w.create(w.owner, "집합 장소 변경", "ALL", true, null);
    String noticeId = id(written);
    assertThat(text(written.get("notice").get("reads"))).isEqualTo("0/3");

    // Seeing it in the list is not reading it; opening the detail is.
    f.list(a);
    assertThat(text(reads(w, noticeId))).isEqualTo("0/3");
    open(a, noticeId);
    open(b, noticeId);
    assertThat(text(reads(w, noticeId))).isEqualTo("2/3");
    JsonNode listed = f.read(w.notices(""), w.owner.session()).get("items").get(0);
    assertThat(text(listed.get("reads"))).isEqualTo("2/3");

    // Opening again or reading the count writes nothing new.
    int rows = notificationRows();
    open(a, noticeId);
    f.read(w.notices(""), w.owner.session());
    assertThat(notificationRows()).isEqualTo(rows);
    assertThat(text(reads(w, noticeId))).isEqualTo("2/3");

    // An edit without 다시 알림 keeps the count; with it, everyone is unread again.
    JsonNode quiet =
        f.json.readTree(
            w.patch(w.owner, noticeId, "{\"expectedVersion\":1,\"title\":\"집합 장소 변경(정정)\"}")
                .andReturn()
                .getResponse()
                .getContentAsString());
    assertThat(text(quiet.get("notice").get("reads"))).isEqualTo("2/3");
    w.patch(w.owner, noticeId, "{\"expectedVersion\":2,\"body\":\"대강당으로\",\"notify\":true}");
    assertThat(text(reads(w, noticeId))).isEqualTo("0/3");
    open(c, noticeId);
    assertThat(text(reads(w, noticeId))).isEqualTo("1/3");

    // A cancelled participant leaves the count; someone who came after the publish is not in it.
    w.withdraw(c);
    w.participant("라", "010-6100-0004");
    assertThat(text(reads(w, noticeId))).isEqualTo("0/2");
  }

  /** #712: archiving marks the notifications read, but only people who opened it are counted. */
  @Test
  void archivingThenUnarchivingKeepsOnlyRealReads() throws Exception {
    World w = f.world();
    Person a = w.participant("가", "010-6300-0001");
    Person b = w.participant("나", "010-6300-0002");
    w.participant("다", "010-6300-0003");

    String noticeId = id(w.create(w.owner, "숙소 배정", "ALL", true, null));
    open(a, noticeId);
    assertThat(text(reads(w, noticeId))).isEqualTo("1/3");

    w.command(w.owner, noticeId, "archive", 1).andExpect(status().isOk());
    assertThat(text(reads(w, noticeId))).isEqualTo("null");
    w.command(w.owner, noticeId, "unarchive", 2).andExpect(status().isOk());

    assertThat(text(reads(w, noticeId))).isEqualTo("1/3");
    JsonNode listed = f.read(w.notices(""), w.owner.session()).get("items").get(0);
    assertThat(text(listed.get("reads"))).isEqualTo("1/3");

    // The participant still sees it read, and opening it now counts.
    assertThat(f.list(b).get("items").get(0).get("unread").asBoolean()).isFalse();
    open(b, noticeId);
    assertThat(text(reads(w, noticeId))).isEqualTo("2/3");
  }

  @Test
  void onlyPublishedNoticesParticipantsSeeHaveACount() throws Exception {
    World w = f.world();
    Person leader = w.participant("조장", "010-6200-0001");
    Person member = w.participant("조원", "010-6200-0002");
    w.publishGroup(leader, member);

    String leaders = id(w.create(w.owner, "조장 모임", "LEADERS", true, null));
    assertThat(text(reads(w, leaders))).isEqualTo("0/1");
    open(leader, leaders);
    assertThat(text(reads(w, leaders))).isEqualTo("1/1");

    assertThat(text(w.create(w.owner, "운영진", "STAFF", true, null).get("notice").get("reads")))
        .isEqualTo("null");
    String draft = id(w.create(w.owner, "초안", "ALL", false, null));
    assertThat(text(reads(w, draft))).isEqualTo("null");

    String archived = id(w.create(w.owner, "치울 공지", "ALL", true, null));
    w.command(w.owner, archived, "archive", 1).andExpect(status().isOk());
    assertThat(text(reads(w, archived))).isEqualTo("null");

    // Participants never get the count.
    JsonNode mine = f.list(leader).get("items").get(0);
    assertThat(mine.has("reads")).isFalse();
  }
}
