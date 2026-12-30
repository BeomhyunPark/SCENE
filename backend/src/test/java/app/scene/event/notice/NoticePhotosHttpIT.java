package app.scene.event.notice;

import static app.scene.event.notice.NoticeFixture.PARTICIPANT_NOTICES;
import static app.scene.event.notice.NoticeFixture.write;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.event.notice.NoticeFixture.Operator;
import app.scene.event.notice.NoticeFixture.Person;
import app.scene.event.notice.NoticeFixture.World;
import app.scene.support.PostgresTestcontainer;
import jakarta.servlet.http.Cookie;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Map;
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

/** 공지 사진 (DEC-185, #1508). */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class NoticePhotosHttpIT {

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;

  NoticeFixture f;

  @BeforeEach
  void setUp() {
    f = new NoticeFixture(context, jdbc, json);
  }

  @Test
  void photosAreReadInOrderByWhoeverReadsTheNotice() throws Exception {
    World w = f.world();
    Person person = w.participant("가", "010-7100-0001");
    JsonNode notice =
        w.create(w.owner, "주차 안내", "ALL", true, photos(photo(1), photo(2))).get("notice");
    String id = notice.get("noticeId").asString();
    List<String> ids = ids(notice);
    assertThat(ids).hasSize(2);
    assertThat(ids(f.read(w.notices("/" + id), w.owner.session()))).isEqualTo(ids);
    assertThat(ids(f.read(w.notices(""), w.owner.session()).get("items").get(0))).isEqualTo(ids);
    assertThat(ids(f.read(PARTICIPANT_NOTICES + "/" + id, person.session()))).isEqualTo(ids);

    open(PARTICIPANT_NOTICES + "/" + id, ids.get(1), person.session())
        .andExpect(status().isOk())
        .andExpect(content().contentType("image/jpeg"))
        .andExpect(content().bytes(jpeg(2)))
        .andExpect(header().string("Cache-Control", "max-age=86400, private"));
    open(w.notices("/" + id), ids.get(0), w.owner.session())
        .andExpect(status().isOk())
        .andExpect(content().bytes(jpeg(1)));
  }

  @Test
  void aPhotoClosesWithItsNotice() throws Exception {
    World w = f.world();
    Person leader = w.participant("조장", "010-7110-0001");
    Person member = w.participant("조원", "010-7110-0002");
    w.publishGroup(leader, member);
    JsonNode notice = w.create(w.owner, "조장 모임", "LEADERS", false, photos(photo(1))).get("notice");
    String id = notice.get("noticeId").asString();
    String photo = ids(notice).get(0);
    String path = PARTICIPANT_NOTICES + "/" + id;

    // A draft is for operators only.
    open(path, photo, leader.session()).andExpect(status().isNotFound());
    w.command(w.owner, id, "publish", 1).andExpect(status().isOk());
    open(path, photo, leader.session()).andExpect(status().isOk());
    open(path, photo, member.session()).andExpect(status().isNotFound());
    f.mvc.perform(get(path + "/photos/" + photo)).andExpect(status().isUnauthorized());

    // Neither through another notice, nor another event, nor an operator from elsewhere.
    String other =
        w.create(w.owner, "모두", "ALL", true, null).get("notice").get("noticeId").asString();
    open(PARTICIPANT_NOTICES + "/" + other, photo, member.session())
        .andExpect(status().isNotFound());
    World elsewhere = f.world();
    open(elsewhere.notices("/" + id), photo, elsewhere.owner.session())
        .andExpect(status().isNotFound());
    open(w.notices("/" + id), photo, elsewhere.owner.session()).andExpect(status().isNotFound());

    w.command(w.owner, id, "archive", 2).andExpect(status().isOk());
    open(path, photo, leader.session()).andExpect(status().isNotFound());
    open(w.notices("/" + id), photo, w.owner.session()).andExpect(status().isOk());
  }

  @Test
  void anEditKeepsAddsReordersAndRemoves() throws Exception {
    World w = f.world();
    Person person = w.participant("가", "010-7120-0001");
    JsonNode notice =
        w.create(w.owner, "주차", "ALL", true, photos(photo(1), photo(2))).get("notice");
    String id = notice.get("noticeId").asString();
    List<String> first = ids(notice);
    long feed = w.participantNotices();

    // The same list, or none in the body: nothing changes.
    patched(w, id, 1, "\"photos\":[" + kept(first.get(0)) + "," + kept(first.get(1)) + "]", 1);
    JsonNode pinned = patched(w, id, 1, "\"pinned\":true", 2);
    assertThat(ids(pinned)).isEqualTo(first);
    assertThat(pinned.get("editedAt").isNull()).isTrue();

    JsonNode edited =
        patched(
            w,
            id,
            2,
            "\"notify\":true,\"photos\":[" + photo(3) + "," + kept(first.get(0)) + "]",
            3);
    List<String> second = ids(edited);
    assertThat(second).hasSize(2).endsWith(first.get(0)).doesNotContain(first.get(1));
    assertThat(edited.get("editedAt").isNull()).isFalse();
    assertThat(w.participantNotices()).isEqualTo(feed + 2);
    assertThat(w.notificationsFor(person.id(), "NOTICE_UPDATED")).isEqualTo(1);
    open(PARTICIPANT_NOTICES + "/" + id, second.get(0), person.session())
        .andExpect(content().bytes(jpeg(3)));
    open(PARTICIPANT_NOTICES + "/" + id, first.get(1), person.session())
        .andExpect(status().isNotFound());

    assertThat(ids(patched(w, id, 3, "\"photos\":[]", 4))).isEmpty();
    assertThat(stored(w)).isZero();
  }

  @Test
  void aDeletedDraftTakesItsPhotos() throws Exception {
    World w = f.world();
    String id =
        w.create(w.owner, "초안", "ALL", false, photos(photo(1)))
            .get("notice")
            .get("noticeId")
            .asString();
    assertThat(stored(w)).isEqualTo(1);
    f.mvc
        .perform(
            write(delete(w.notices("/" + id)), w.owner.session()).param("expectedVersion", "1"))
        .andExpect(status().isNoContent());
    assertThat(stored(w)).isZero();
  }

  /** People may be in the pictures, so they go with the event's personal data; the text stays. */
  @Test
  void clearingPersonalDataTakesThePhotosAndLeavesTheText() throws Exception {
    World w = f.world();
    String id =
        w.create(w.owner, "집합 장소", "ALL", true, photos(photo(1), photo(2)))
            .get("notice")
            .get("noticeId")
            .asString();
    jdbc.update("UPDATE events SET lifecycle_status = 'ENDED' WHERE id = ?", w.eventId);
    String name =
        jdbc.queryForObject("SELECT name FROM events WHERE id = ?", String.class, w.eventId);
    f.mvc
        .perform(
            write(
                    post("/api/v1/operator/events/" + w.eventId + "/privacy-cleanup"),
                    w.owner.session())
                .content(json.writeValueAsString(Map.of("eventName", name))))
        .andExpect(status().isOk());
    assertThat(stored(w)).isZero();
    JsonNode left = f.read(w.notices("/" + id), w.owner.session());
    assertThat(left.get("title").asString()).isEqualTo("집합 장소");
    assertThat(ids(left)).isEmpty();
  }

  @Test
  void onlyFiveJpegsOfThisNoticeAreTaken() throws Exception {
    World w = f.world();
    String five = String.join(",", photo(1), photo(2), photo(3), photo(4), photo(5));
    String id =
        w.create(w.owner, "다섯 장", "ALL", true, "\"photos\":[" + five + "]")
            .get("notice")
            .get("noticeId")
            .asString();
    String mine = ids(f.read(w.notices("/" + id), w.owner.session())).get(0);
    String other =
        w.create(w.owner, "다른 공지", "ALL", true, null).get("notice").get("noticeId").asString();

    String png = Base64.getEncoder().encodeToString(new byte[] {(byte) 0x89, 'P', 'N', 'G', 1, 2});
    for (String bad :
        List.of(
            "null",
            "{}",
            "[" + five + "," + photo(6) + "]",
            "[null]",
            "[{}]",
            "[" + kept("x") + "]",
            "[" + kept(mine) + "]",
            "[{\"mediaType\":\"image/png\",\"data\":\"" + png + "\"}]",
            "[{\"mediaType\":\"image/jpeg\",\"data\":\"" + png + "\"}]",
            "[{\"mediaType\":\"image/jpeg\",\"data\":\"***\"}]")) {
      w.patch(w.owner, other, "{\"expectedVersion\":1,\"photos\":" + bad + "}")
          .andExpect(status().isBadRequest())
          .andExpect(jsonPath("$.errors[0].field").value("photos"));
    }
    w.patch(
            w.owner,
            id,
            "{\"expectedVersion\":1,\"photos\":[" + kept(mine) + "," + kept(mine) + "]}")
        .andExpect(status().isBadRequest());
    f.mvc
        .perform(
            write(post(w.notices("")), w.owner.session())
                .content(
                    "{\"title\":\"가\",\"body\":\"나\",\"audience\":[{\"type\":\"ALL\"}],\"photos\":["
                        + kept(mine)
                        + "]}"))
        .andExpect(status().isBadRequest());
    assertThat(stored(w)).isEqualTo(5);

    Operator staff = w.operator("STAFF");
    w.patch(staff, id, "{\"expectedVersion\":1,\"photos\":[]}").andExpect(status().isForbidden());
    open(w.notices("/" + id), mine, staff.session()).andExpect(status().isOk());
  }

  private JsonNode patched(World w, String id, int version, String keys, int after)
      throws Exception {
    JsonNode notice =
        json.readTree(
                w.patch(w.owner, id, "{\"expectedVersion\":" + version + "," + keys + "}")
                    .andExpect(status().isOk())
                    .andReturn()
                    .getResponse()
                    .getContentAsString())
            .get("notice");
    assertThat(notice.get("version").asInt()).isEqualTo(after);
    return notice;
  }

  private ResultActions open(String notice, String photoId, Cookie session) throws Exception {
    return f.mvc.perform(get(notice + "/photos/" + photoId).cookie(session));
  }

  private int stored(World w) {
    return jdbc.queryForObject(
        "SELECT count(*) FROM notice_photos WHERE event_id = ?", Integer.class, w.eventId);
  }

  private static List<String> ids(JsonNode notice) {
    List<String> out = new ArrayList<>();
    notice.get("photoIds").forEach(id -> out.add(UUID.fromString(id.asString()).toString()));
    return out;
  }

  private static String photos(String... entries) {
    return "\"photos\":[" + String.join(",", entries) + "]";
  }

  private static String kept(String id) {
    return "{\"photoId\":\"" + id + "\"}";
  }

  private static String photo(int mark) {
    return "{\"mediaType\":\"image/jpeg\",\"data\":\""
        + Base64.getEncoder().encodeToString(jpeg(mark))
        + "\"}";
  }

  private static byte[] jpeg(int mark) {
    return new byte[] {(byte) 0xff, (byte) 0xd8, (byte) 0xff, (byte) mark};
  }
}
