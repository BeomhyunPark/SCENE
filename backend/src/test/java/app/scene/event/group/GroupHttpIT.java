package app.scene.event.group;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.common.web.RequestIdFilter;
import app.scene.support.PostgresTestcontainer;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import jakarta.servlet.http.Cookie;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers;
import org.springframework.session.web.http.SessionRepositoryFilter;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Group board, groups, assignments, and leaders (#299, DEC-072, api.md "조 편성"). */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class GroupHttpIT {

  private static final String OPERATOR_COOKIE = "SCENE_SESSION";
  private static final String CSRF_COOKIE = "XSRF-TOKEN";
  private static final String CSRF_HEADER = "X-XSRF-TOKEN";
  private static final String CSRF = "csrf-token";
  private static final String BAD = "VALIDATION_FAILED";
  private static final String MISSING = "RESOURCE_NOT_FOUND";
  private static final String STALE = "CONCURRENT_MODIFICATION";
  private static final String NAME = "홍길동비밀이름";
  private static final String PHONE = "010-9876-5432";
  private static final String SECRET_CELL = "비밀셀이름";

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;
  @Autowired GroupService service;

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
  void boardListsActiveParticipantsWithFilterAnswersAndWithdrawnApart() throws Exception {
    World w = world();
    UUID gender =
        w.preset("GENDER", "SINGLE_CHOICE", options("opt_female", "여성", "opt_male", "남성"));
    UUID attendance =
        w.preset(
            "ATTENDANCE",
            "SINGLE_CHOICE",
            options("opt_full", "전체", "opt_partial", "부분", "opt_worship", "집회만"));
    UUID middle = w.preset("MIDDLE_GROUP", "SHORT_TEXT", "{}");
    UUID cell = w.preset("CELL", "SHORT_TEXT", "{}");

    UUID full = w.participant("가나", "010-1000-0001", "94");
    w.answer(full, gender, "{\"optionId\":\"opt_female\"}");
    w.answer(full, attendance, "{\"optionId\":\"opt_worship\"}");
    w.answer(full, middle, "{\"text\":\"  청년1부 \"}");
    w.answer(full, cell, "{\"text\":\"다윗셀\"}");
    UUID none = w.participant("나다", "010-1000-0002", null);
    UUID blank = w.participant("다라", "010-1000-0003", "95");
    w.answer(blank, cell, "{\"text\":\"   \"}");
    w.answer(blank, gender, "{\"optionId\":\"opt_male\"}");
    UUID withdrawn = w.participant("철회자", "010-1000-0004", "97");

    JsonNode empty = board(w);
    assertThat(empty.propertyNames())
        .containsExactly(
            "eventStatus",
            "boardVersion",
            "groups",
            "participants",
            "withdrawn",
            "publication",
            "slots",
            "autoOptions");
    // No setup card: no attendance slots (#315).
    assertThat(empty.get("slots").isNull()).isTrue();
    assertThat(empty.get("eventStatus").asString()).isEqualTo("ACTIVE");
    assertThat(empty.get("boardVersion").asLong()).isZero();
    assertThat(empty.get("participants").size()).isEqualTo(4);
    assertThat(empty.get("publication").get("hasUnpublishedChanges").asBoolean()).isFalse();

    String g1 = createGroup(w, "1조");
    assign(w, change(withdrawn, null, g1), change(full, null, g1));
    w.withdraw(withdrawn);

    JsonNode b = board(w);
    assertThat(names(b.get("participants"))).containsExactly("가나", "나다", "다라");
    JsonNode first = b.get("participants").get(0);
    assertThat(first.propertyNames())
        .containsExactly(
            "participantId",
            "applicationId",
            "name",
            "cohort",
            "gender",
            "attendance",
            "middleGroup",
            "cell",
            "newcomer",
            "groupId",
            "leader",
            "deputy",
            "position",
            "publishedGroupId",
            "publishedLeader",
            "publishedDeputy",
            "slotIds",
            "staff");
    assertThat(first.get("slotIds").isNull()).isTrue();
    // No 구분 question on this form (#1303): nobody is staff.
    assertThat(first.get("staff").asBoolean()).isFalse();
    assertThat(first.get("cohort").asString()).isEqualTo("94");
    assertThat(first.get("gender").get("optionId").asString()).isEqualTo("opt_female");
    assertThat(first.get("gender").get("label").asString()).isEqualTo("여성");
    assertThat(first.get("attendance").asString()).isEqualTo("WORSHIP_ONLY");
    assertThat(first.get("middleGroup").asString()).isEqualTo("청년1부");
    assertThat(first.get("cell").asString()).isEqualTo("다윗셀");
    assertThat(first.get("groupId").asString()).isEqualTo(g1);
    assertThat(first.get("leader").asBoolean()).isFalse();
    assertThat(first.get("publishedGroupId").isNull()).isTrue();
    assertThat(first.get("publishedLeader").asBoolean()).isFalse();
    // 가나's whole phone, not a bare "0001": the row carries random UUIDs that can contain "0001".
    assertThat(first.toString()).doesNotContain(PHONE).doesNotContain("010-1000-0001");
    // I6 (#348): the SUBMITTED application, the same id the 현장 운영 roster gives.
    for (JsonNode person : b.get("participants")) {
      assertThat(person.get("applicationId").asString())
          .isEqualTo(submittedApplication(UUID.fromString(person.get("participantId").asString())));
    }

    JsonNode bare = item(b.get("participants"), none);
    assertThat(bare.get("cohort").isNull()).isTrue();
    assertThat(bare.get("gender").isNull()).isTrue();
    assertThat(bare.get("attendance").asString()).isEqualTo("FULL");
    assertThat(bare.get("middleGroup").isNull()).isTrue();
    assertThat(bare.get("cell").isNull()).isTrue();
    // No NEWCOMER question on this form: no answer for anyone.
    assertThat(bare.get("newcomer").isNull()).isTrue();
    assertThat(first.get("newcomer").isNull()).isTrue();
    assertThat(bare.get("groupId").isNull()).isTrue();
    JsonNode spaces = item(b.get("participants"), blank);
    assertThat(spaces.get("cell").isNull()).isTrue();
    assertThat(spaces.get("gender").get("label").asString()).isEqualTo("남성");

    JsonNode gone = b.get("withdrawn");
    assertThat(gone.size()).isEqualTo(1);
    assertThat(gone.get(0).propertyNames()).containsExactly("participantId", "name", "groupId");
    assertThat(gone.get(0).get("participantId").asString()).isEqualTo(withdrawn.toString());
    assertThat(gone.get(0).get("groupId").asString()).isEqualTo(g1);

    JsonNode publication = b.get("publication");
    assertThat(publication.propertyNames())
        .containsExactly(
            "lastPublishedAt",
            "lastPublishedByDisplayName",
            "lastPublishedBoardVersion",
            "activeCount",
            "assignedCount",
            "unassignedCount",
            "changedParticipantCount",
            "groupChanges",
            "hasUnpublishedChanges");
    assertThat(publication.get("lastPublishedAt").isNull()).isTrue();
    assertThat(publication.get("lastPublishedByDisplayName").isNull()).isTrue();
    assertThat(publication.get("lastPublishedBoardVersion").isNull()).isTrue();
    assertThat(publication.get("activeCount").asLong()).isEqualTo(3);
    assertThat(publication.get("assignedCount").asLong()).isEqualTo(1);
    assertThat(publication.get("unassignedCount").asLong()).isEqualTo(2);
    assertThat(publication.get("changedParticipantCount").asLong()).isEqualTo(1);
    assertThat(publication.get("groupChanges").asLong()).isEqualTo(1);
    assertThat(publication.get("hasUnpublishedChanges").asBoolean()).isTrue();

    // A hidden question reads as no answer; a hidden ATTENDANCE question reads as FULL.
    jdbc.update("UPDATE fields SET hidden = true WHERE id IN (?, ?, ?)", gender, attendance, cell);
    JsonNode hidden = item(board(w).get("participants"), full);
    assertThat(hidden.get("gender").isNull()).isTrue();
    assertThat(hidden.get("attendance").asString()).isEqualTo("FULL");
    assertThat(hidden.get("cell").isNull()).isTrue();
    assertThat(hidden.get("middleGroup").asString()).isEqualTo("청년1부");
  }

  @Test
  void boardReadsTheNewcomerFromTheMiddleGroupOptionAsTrueFalseOrNull() throws Exception {
    World w = world();
    UUID yes = w.participant("가새", "010-1100-0001", "94");
    UUID no = w.participant("나기존", "010-1100-0002", "95");
    UUID before = w.participant("다이전", "010-1100-0003", "96");

    // No middle group or cell question offers the option yet.
    assertThat(item(board(w).get("participants"), yes).get("newcomer").isNull()).isTrue();

    // The operator reworded the option: the id still decides (DEC-070 Follow-up 2026-11-17).
    UUID middle =
        w.preset(
            "MIDDLE_GROUP",
            "DROPDOWN",
            "{\"options\":[{\"optionId\":\"opt_mg_a\",\"label\":\"청년1부\",\"group\":null,\"hidden\":false,\"showWhen\":null},{\"optionId\":\"opt_newcomer\",\"label\":\"처음이에요\",\"group\":null,\"hidden\":false,\"showWhen\":null}]}");
    w.answer(yes, middle, "{\"optionId\":\"opt_newcomer\"}");
    w.answer(no, middle, "{\"optionId\":\"opt_mg_a\"}");
    JsonNode b = board(w);
    JsonNode newcomer = item(b.get("participants"), yes);
    assertThat(newcomer.get("newcomer").asBoolean()).isTrue();
    assertThat(newcomer.get("middleGroup").asString()).isEqualTo("처음이에요");
    assertThat(item(b.get("participants"), no).get("newcomer").isBoolean()).isTrue();
    assertThat(item(b.get("participants"), no).get("newcomer").asBoolean()).isFalse();
    assertThat(item(b.get("participants"), no).get("middleGroup").asString()).isEqualTo("청년1부");
    // Applied before the question existed: no answer.
    assertThat(item(b.get("participants"), before).get("newcomer").isNull()).isTrue();

    // Turned off: no answer for anyone, the stored answers stay.
    jdbc.update("UPDATE fields SET hidden = true WHERE id = ?", middle);
    JsonNode off = board(w);
    assertThat(item(off.get("participants"), yes).get("newcomer").isNull()).isTrue();
    assertThat(item(off.get("participants"), no).get("newcomer").isNull()).isTrue();
  }

  @Test
  void groupsAreCreatedRenamedReorderedAndDeletedWithVersions() throws Exception {
    World w = world();
    JsonNode created =
        json.readTree(created(write(post(groupsPath(w)), w.owner, "{\"name\":\" 1조 \"}")));
    assertThat(created.propertyNames()).containsExactly("group", "boardVersion");
    JsonNode group = created.get("group");
    assertThat(group.propertyNames()).containsExactly("groupId", "name", "sortOrder", "version");
    assertThat(group.get("name").asString()).isEqualTo("1조");
    assertThat(group.get("sortOrder").asInt()).isZero();
    assertThat(group.get("version").asInt()).isZero();
    assertThat(created.get("boardVersion").asLong()).isEqualTo(1);
    String g1 = group.get("groupId").asString();
    String g2 = createGroup(w, "2조");
    String g3 = createGroup(w, "3조");
    assertThat(board(w).get("groups").get(2).get("sortOrder").asInt()).isEqualTo(2);

    String longName = "{\"name\":\"" + "가".repeat(50) + "\"}";
    created(write(post(groupsPath(w)), w.owner, longName));
    problem(write(post(groupsPath(w)), w.owner, longName), 409, "CONFLICT");
    problem(write(post(groupsPath(w)), w.owner, "{\"name\":\"  \"}"), 400, BAD)
        .andExpect(jsonPath("$.errors[0].field").value("name"));
    problem(write(post(groupsPath(w)), w.owner, "{\"name\":\"" + "가".repeat(51) + "\"}"), 400, BAD);
    problem(write(post(groupsPath(w)), w.owner, null), 400, BAD);
    assertThat(boardVersion(w)).isEqualTo(4);

    JsonNode renamed = json.readTree(ok(rename(w, g1, "첫째 조", 0)));
    assertThat(renamed.get("group").get("name").asString()).isEqualTo("첫째 조");
    assertThat(renamed.get("group").get("version").asInt()).isEqualTo(1);
    assertThat(renamed.get("boardVersion").asLong()).isEqualTo(5);
    problem(rename(w, g1, "다른 이름", 0), 409, STALE).andExpect(jsonPath("$.version").value(1));
    JsonNode same = json.readTree(ok(rename(w, g1, "첫째 조", 1)));
    assertThat(same.get("group").get("version").asInt()).isEqualTo(1);
    assertThat(same.get("boardVersion").asLong()).isEqualTo(5);
    problem(rename(w, g1, "가".repeat(50), 1), 409, "CONFLICT");
    problem(write(patch(groupPath(w, g1)), w.owner, "{\"name\":\"x\"}"), 400, BAD)
        .andExpect(jsonPath("$.errors[0].field").value("expectedVersion"));
    problem(rename(w, UUID.randomUUID().toString(), "x", 0), 404, MISSING);
    jdbc.update("DELETE FROM groups WHERE event_id = ? AND name LIKE '가가%'", w.eventId);

    String order = "{\"groupIds\":[\"" + g3 + "\",\"" + g1 + "\",\"" + g2 + "\"]}";
    JsonNode reordered = json.readTree(ok(write(put(groupsPath(w) + "/order"), w.owner, order)));
    assertThat(reordered.propertyNames()).containsExactly("boardVersion");
    assertThat(reordered.get("boardVersion").asLong()).isEqualTo(6);
    assertThat(groupIds(board(w))).containsExactly(g3, g1, g2);
    // Default names stay with the position; "첫째 조" is the operator's own and only counts one.
    assertThat(names(board(w).get("groups"))).containsExactly("1조", "첫째 조", "3조");
    JsonNode unchanged = json.readTree(ok(write(put(groupsPath(w) + "/order"), w.owner, order)));
    assertThat(unchanged.get("boardVersion").asLong()).isEqualTo(6);
    for (String wrong :
        List.of(
            "{\"groupIds\":[\"" + g3 + "\",\"" + g1 + "\"]}",
            "{\"groupIds\":[\"" + g3 + "\",\"" + g1 + "\",\"" + g1 + "\"]}",
            "{\"groupIds\":[\""
                + g3
                + "\",\""
                + g1
                + "\",\""
                + g2
                + "\",\""
                + UUID.randomUUID()
                + "\"]}",
            "{\"groupIds\":[\"" + g3 + "\",\"" + g1 + "\",\"" + UUID.randomUUID() + "\"]}")) {
      problem(write(put(groupsPath(w) + "/order"), w.owner, wrong), 409, "CONFLICT");
    }
    problem(write(put(groupsPath(w) + "/order"), w.owner, "{\"groupIds\":[\"x\"]}"), 400, BAD)
        .andExpect(jsonPath("$.errors[0].field").value("groupIds"));

    UUID a = w.participant("가", "010-2000-0001", "94");
    UUID b = w.participant("나", "010-2000-0002", "95");
    UUID gone = w.participant("다", "010-2000-0003", "96");
    assign(w, change(a, null, g1), change(b, null, g1), change(gone, null, g1));
    ok(leaders(w, g1, 1, a));
    w.withdraw(gone);
    int logs = logCount(w);

    problem(write(delete(groupPath(w, g1)), w.owner, null), 400, BAD)
        .andExpect(jsonPath("$.errors[0].field").value("expectedVersion"));
    problem(write(delete(groupPath(w, g1) + "?expectedVersion=x"), w.owner, null), 400, BAD);
    problem(write(delete(groupPath(w, g1) + "?expectedVersion=1"), w.owner, null), 409, STALE)
        .andExpect(jsonPath("$.version").value(2));
    problem(
        write(
            delete(groupPath(w, UUID.randomUUID().toString()) + "?expectedVersion=0"),
            w.owner,
            null),
        404,
        MISSING);
    long before = boardVersion(w);
    JsonNode deleted =
        json.readTree(ok(write(delete(groupPath(w, g1) + "?expectedVersion=2"), w.owner, null)));
    assertThat(deleted.propertyNames()).containsExactly("unassignedCount", "boardVersion");
    assertThat(deleted.get("unassignedCount").asInt()).isEqualTo(3);
    assertThat(deleted.get("boardVersion").asLong()).isEqualTo(before + 1);
    JsonNode after = board(w);
    assertThat(groupIds(after)).containsExactly(g3, g2);
    assertThat(names(after.get("groups"))).containsExactly("1조", "2조");
    assertThat(item(after.get("participants"), a).get("groupId").isNull()).isTrue();
    assertThat(item(after.get("participants"), a).get("leader").asBoolean()).isFalse();
    assertThat(after.get("withdrawn").size()).isZero();
    assertThat(logCount(w)).isEqualTo(logs + 3);
    List<Map<String, Object>> rows =
        jdbc.queryForList(
            "SELECT participant_id, from_group_id, to_group_id, leader_before, leader_after"
                + " FROM group_assignment_logs WHERE event_id = ? AND cause = 'GROUP_DELETED'",
            w.eventId);
    assertThat(rows).hasSize(3);
    for (Map<String, Object> row : rows) {
      assertThat(row.get("from_group_id").toString()).isEqualTo(g1);
      assertThat(row.get("to_group_id")).isNull();
      assertThat(row.get("leader_after")).isEqualTo(false);
      assertThat(row.get("leader_before")).isEqualTo(row.get("participant_id").equals(a));
    }
  }

  @Test
  void groupCountIsCapped() throws Exception {
    World w = world();
    for (int i = 0; i < GroupService.GROUPS_MAX; i++) {
      jdbc.update(
          """
          INSERT INTO groups (
            id, space_id, event_id, name, sort_order, version, created_by, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, 0, ?, now(), now())
          """,
          UUID.randomUUID(),
          w.spaceId,
          w.eventId,
          "조" + i,
          i,
          w.ownerId);
    }
    problem(write(post(groupsPath(w)), w.owner, "{\"name\":\"새 조\"}"), 409, "CONFLICT");
  }

  @Test
  void groupNumbersFollowTheBoardPositionAfterDeleteAndReorder() throws Exception {
    World w = world();
    List<String> ids = new ArrayList<>();
    for (int i = 1; i <= 5; i++) {
      ids.add(createGroup(w, i + "조"));
    }
    UUID lead = w.participant("가", "010-2100-0001", "94");
    UUID mate = w.participant("나", "010-2100-0002", "95");
    assign(w, change(lead, null, ids.get(3)), change(mate, null, ids.get(3)));
    ok(leaders(w, ids.get(3), 0, lead));

    // Deleting 3조 pulls 4조 and 5조 forward; the members and the leader go with their group.
    long before = boardVersion(w);
    ok(write(delete(groupPath(w, ids.get(2)) + "?expectedVersion=0"), w.owner, null));
    JsonNode afterDelete = board(w);
    assertThat(afterDelete.get("boardVersion").asLong()).isEqualTo(before + 1);
    assertThat(names(afterDelete.get("groups"))).containsExactly("1조", "2조", "3조", "4조");
    assertThat(groupIds(afterDelete))
        .containsExactly(ids.get(0), ids.get(1), ids.get(3), ids.get(4));
    assertThat(members(afterDelete, ids.get(3))).containsExactly(lead, mate);
    assertThat(item(afterDelete.get("participants"), lead).get("leader").asBoolean()).isTrue();
    // A renumbered group's version moves like a rename, so a stale rename or delete is refused.
    assertThat(groupVersion(w, ids.get(3))).isEqualTo(2);
    assertThat(groupVersion(w, ids.get(0))).isZero();

    // Swapping 2조 and 3조: the names stay in place and the people trade.
    String swap = order(ids.get(0), ids.get(3), ids.get(1), ids.get(4));
    ok(write(put(groupsPath(w) + "/order"), w.owner, swap));
    JsonNode swapped = board(w);
    assertThat(names(swapped.get("groups"))).containsExactly("1조", "2조", "3조", "4조");
    assertThat(swapped.get("groups").get(1).get("groupId").asString()).isEqualTo(ids.get(3));
    assertThat(members(swapped, ids.get(3))).containsExactly(lead, mate);

    // Moving 2조 behind 4조: it becomes 4조 and the two between move up to 2조 and 3조.
    ok(
        write(
            put(groupsPath(w) + "/order"),
            w.owner,
            order(ids.get(0), ids.get(1), ids.get(4), ids.get(3))));
    JsonNode moved = board(w);
    assertThat(names(moved.get("groups"))).containsExactly("1조", "2조", "3조", "4조");
    assertThat(moved.get("groups").get(3).get("groupId").asString()).isEqualTo(ids.get(3));

    // An operator's own name keeps its text but still counts a position: 1조, 찬양팀, 3조, 4조.
    JsonNode own = json.readTree(ok(rename(w, ids.get(1), "찬양팀", groupVersion(w, ids.get(1)))));
    assertThat(own.get("group").get("name").asString()).isEqualTo("찬양팀");
    ok(
        write(
            put(groupsPath(w) + "/order"),
            w.owner,
            order(ids.get(0), ids.get(4), ids.get(1), ids.get(3))));
    assertThat(names(board(w).get("groups"))).containsExactly("1조", "2조", "찬양팀", "4조");
    ok(
        write(
            delete(groupPath(w, ids.get(0)) + "?expectedVersion=" + groupVersion(w, ids.get(0))),
            w.owner,
            null));
    assertThat(names(board(w).get("groups"))).containsExactly("1조", "찬양팀", "3조");

    // Typing any "N조" gives the group back its own position number.
    JsonNode back = json.readTree(ok(rename(w, ids.get(1), "9조", groupVersion(w, ids.get(1)))));
    assertThat(back.get("group").get("name").asString()).isEqualTo("2조");
    // "조 추가" makes the next position; an "N조" sent by an older screen is read the same way.
    JsonNode added =
        json.readTree(created(write(post(groupsPath(w)), w.owner, "{\"name\":\"2조\"}")));
    assertThat(added.get("group").get("name").asString()).isEqualTo("4조");
    assertThat(names(board(w).get("groups"))).containsExactly("1조", "2조", "3조", "4조");
  }

  @Test
  void anOldBoardWithGapsIsNumberedOnItsNextWrite() throws Exception {
    World w = world();
    // Groups saved before #1098 kept their names when a middle one was deleted: 1조, 2조, 4조, 5조.
    for (String name : List.of("1조", "2조", "4조", "5조")) {
      jdbc.update(
          """
          INSERT INTO groups (
            id, space_id, event_id, name, sort_order, version, created_by, created_at, updated_at)
          VALUES (?, ?, ?, ?, (SELECT coalesce(max(sort_order) + 1, 0) FROM groups
            WHERE event_id = ?), 0, ?, now(), now())
          """,
          UUID.randomUUID(),
          w.spaceId,
          w.eventId,
          name,
          w.eventId,
          w.ownerId);
    }
    assertThat(names(board(w).get("groups"))).containsExactly("1조", "2조", "4조", "5조");
    JsonNode added =
        json.readTree(created(write(post(groupsPath(w)), w.owner, "{\"name\":\"3조\"}")));
    assertThat(added.get("group").get("name").asString()).isEqualTo("5조");
    assertThat(names(board(w).get("groups"))).containsExactly("1조", "2조", "3조", "4조", "5조");
  }

  @Test
  void assignmentsMoveUnassignAndTreatTheDestinationAsDone() throws Exception {
    World w = world();
    String g1 = createGroup(w, "1조");
    String g2 = createGroup(w, "2조");
    UUID a = w.participant("가", "010-3000-0001", "94");
    UUID b = w.participant("나", "010-3000-0002", "95");
    long start = boardVersion(w);

    JsonNode first = assign(w, change(a, null, g1), change(b, null, g1));
    assertThat(first.propertyNames()).containsExactly("changed", "alreadyApplied", "boardVersion");
    assertThat(first.get("changed").asInt()).isEqualTo(2);
    assertThat(first.get("alreadyApplied").asInt()).isZero();
    assertThat(first.get("boardVersion").asLong()).isEqualTo(start + 1);

    JsonNode replay = assign(w, change(a, null, g1), change(b, null, g1));
    assertThat(replay.get("changed").asInt()).isZero();
    assertThat(replay.get("alreadyApplied").asInt()).isEqualTo(2);
    assertThat(replay.get("boardVersion").asLong()).isEqualTo(start + 1);
    assertThat(logCount(w)).isEqualTo(2);

    ok(leaders(w, g1, 0, a));
    int groupVersion = groupVersion(w, g1);
    JsonNode moved = assign(w, change(a, g1, g2), change(b, g1, null));
    assertThat(moved.get("changed").asInt()).isEqualTo(2);
    assertThat(groupVersion(w, g1)).isEqualTo(groupVersion);
    JsonNode b2 = board(w);
    assertThat(item(b2.get("participants"), a).get("groupId").asString()).isEqualTo(g2);
    assertThat(item(b2.get("participants"), a).get("leader").asBoolean()).isFalse();
    assertThat(item(b2.get("participants"), b).get("groupId").isNull()).isTrue();
    assertThat(assignmentRows(w)).isEqualTo(1);

    Map<String, Object> log =
        jdbc.queryForMap(
            "SELECT from_group_id, to_group_id, leader_before, leader_after, cause, actor_user_id"
                + " FROM group_assignment_logs WHERE event_id = ? AND participant_id = ?"
                + " ORDER BY seq DESC LIMIT 1",
            w.eventId,
            a);
    assertThat(log.get("from_group_id").toString()).isEqualTo(g1);
    assertThat(log.get("to_group_id").toString()).isEqualTo(g2);
    assertThat(log.get("leader_before")).isEqualTo(true);
    assertThat(log.get("leader_after")).isEqualTo(false);
    assertThat(log.get("cause")).isEqualTo("MOVE");
    assertThat(log.get("actor_user_id")).isEqualTo(w.ownerId);

    JsonNode mixed = assign(w, change(a, g1, g2), change(b, null, g2));
    assertThat(mixed.get("changed").asInt()).isEqualTo(1);
    assertThat(mixed.get("alreadyApplied").asInt()).isEqualTo(1);
  }

  @Test
  void oneConflictSavesNothing() throws Exception {
    World w = world();
    String g1 = createGroup(w, "1조");
    String g2 = createGroup(w, "2조");
    UUID a = w.participant("가", "010-4000-0001", "94");
    UUID b = w.participant("나", "010-4000-0002", "95");
    UUID c = w.participant("다", "010-4000-0003", "96");
    assign(w, change(b, null, g1));
    long version = boardVersion(w);
    int logs = logCount(w);

    String requestId = "req-" + UUID.randomUUID();
    String body =
        mvc.perform(
                assignRequest(w, change(a, null, g2), change(b, null, g2), change(c, g2, g1))
                    .header("X-Request-Id", requestId))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.code").value(STALE))
            .andExpect(jsonPath("$.traceId").value(requestId))
            .andReturn()
            .getResponse()
            .getContentAsString();
    JsonNode problem = json.readTree(body);
    assertThat(problem.get("boardVersion").asLong()).isEqualTo(version);
    JsonNode conflicts = problem.get("conflicts");
    assertThat(conflicts.size()).isEqualTo(2);
    Map<String, String> byParticipant = new LinkedHashMap<>();
    for (JsonNode conflict : conflicts) {
      assertThat(conflict.propertyNames()).containsExactly("participantId", "currentGroupId");
      JsonNode current = conflict.get("currentGroupId");
      byParticipant.put(
          conflict.get("participantId").asString(), current.isNull() ? null : current.asString());
    }
    assertThat(byParticipant).containsEntry(b.toString(), g1).containsEntry(c.toString(), null);

    JsonNode after = board(w);
    assertThat(after.get("boardVersion").asLong()).isEqualTo(version);
    assertThat(item(after.get("participants"), a).get("groupId").isNull()).isTrue();
    assertThat(item(after.get("participants"), b).get("groupId").asString()).isEqualTo(g1);
    assertThat(logCount(w)).isEqualTo(logs);

    // A from group that no longer exists is a conflict, not a missing target.
    problem(assignRequest(w, change(b, UUID.randomUUID().toString(), g2)), 409, STALE);
  }

  @Test
  void assignmentRequestsAreValidatedAndWithdrawnCannotJoin() throws Exception {
    World w = world();
    String g1 = createGroup(w, "1조");
    UUID a = w.participant("가", "010-5000-0001", "94");
    UUID gone = w.participant("나", "010-5000-0002", "95");
    assign(w, change(gone, null, g1));
    w.withdraw(gone);
    String path = "/api/v1/operator/events/" + w.eventId + "/group-assignments";

    for (String wrong :
        List.of(
            "{}",
            "{\"changes\":[]}",
            "{\"changes\":{}}",
            "{\"changes\":[{\"participantId\":\"" + a + "\",\"toGroupId\":null}]}",
            "{\"changes\":[{\"participantId\":\"" + a + "\",\"fromGroupId\":null}]}",
            "{\"changes\":[{\"participantId\":\"x\",\"fromGroupId\":null,\"toGroupId\":null}]}",
            "{\"changes\":[{\"participantId\":\""
                + a
                + "\",\"fromGroupId\":1,\"toGroupId\":null}]}",
            "{\"changes\":[" + change(a, null, g1) + "," + change(a, null, null) + "]}")) {
      problem(write(post(path), w.owner, wrong), 400, BAD)
          .andExpect(jsonPath("$.errors[0].field").value("changes"));
    }
    List<String> many = new ArrayList<>();
    for (int i = 0; i <= GroupService.CHANGES_MAX; i++) {
      many.add(change(UUID.randomUUID(), null, null));
    }
    problem(write(post(path), w.owner, "{\"changes\":[" + String.join(",", many) + "]}"), 400, BAD);
    many.remove(0);
    problem(
        write(post(path), w.owner, "{\"changes\":[" + String.join(",", many) + "]}"), 404, MISSING);

    problem(assignRequest(w, change(UUID.randomUUID(), null, g1)), 404, MISSING);
    problem(assignRequest(w, change(a, null, UUID.randomUUID().toString())), 404, MISSING);
    World elsewhere = world();
    UUID stranger = elsewhere.participant("남", "010-5000-0009", "90");
    String foreignGroup = createGroup(elsewhere, "남의 조");
    problem(assignRequest(w, change(stranger, null, g1)), 404, MISSING);
    problem(assignRequest(w, change(a, null, foreignGroup)), 404, MISSING);

    String g2 = createGroup(w, "2조");
    problem(
            assignRequest(w, change(gone, g1, g2), change(a, null, g2)),
            409,
            "INVALID_STATE_TRANSITION")
        .andExpect(jsonPath("$.reason").value("APPLICATION_NOT_SUBMITTED"))
        .andExpect(jsonPath("$.participantIds[0]").value(gone.toString()))
        .andExpect(jsonPath("$.participantIds.length()").value(1));
    assertThat(item(board(w).get("participants"), a).get("groupId").isNull()).isTrue();
    JsonNode out = assign(w, change(gone, g1, null));
    assertThat(out.get("changed").asInt()).isEqualTo(1);
    assertThat(board(w).get("withdrawn").size()).isZero();
  }

  @Test
  void aGroupHasAtMostOneLeaderAndNamingAnotherReplacesTheFirst() throws Exception {
    World w = world();
    String g1 = createGroup(w, "1조");
    String g2 = createGroup(w, "2조");
    UUID a = w.participant("가", "010-6000-0001", "94");
    UUID b = w.participant("나", "010-6000-0002", "95");
    UUID c = w.participant("다", "010-6000-0003", "96");
    UUID outsider = w.participant("마", "010-6000-0005", "98");
    UUID gone = w.participant("바", "010-6000-0006", "99");
    assign(
        w,
        change(a, null, g1),
        change(b, null, g1),
        change(c, null, g1),
        change(gone, null, g1),
        change(outsider, null, g2));
    w.withdraw(gone);
    long version = boardVersion(w);

    JsonNode set = json.readTree(ok(leaders(w, g1, 0, a)));
    assertThat(set.propertyNames())
        .containsExactly("group", "leaderIds", "deputyIds", "boardVersion");
    assertThat(set.get("group").get("version").asInt()).isEqualTo(1);
    assertThat(set.get("leaderIds").size()).isEqualTo(1);
    assertThat(set.get("leaderIds").get(0).asString()).isEqualTo(a.toString());
    assertThat(set.get("boardVersion").asLong()).isEqualTo(version + 1);

    JsonNode same = json.readTree(ok(leaders(w, g1, 1, a)));
    assertThat(same.get("group").get("version").asInt()).isEqualTo(1);
    assertThat(same.get("boardVersion").asLong()).isEqualTo(version + 1);

    // Two leaders are refused; nothing changes.
    problem(leaders(w, g1, 1, a, b), 400, BAD)
        .andExpect(jsonPath("$.errors[0].field").value("participantIds"));
    problem(leaders(w, g1, 1, a, a), 400, BAD)
        .andExpect(jsonPath("$.errors[0].field").value("participantIds"));
    problem(write(put(groupPath(w, g1) + "/leaders"), w.owner, "{\"participantIds\":[]}"), 400, BAD)
        .andExpect(jsonPath("$.errors[0].field").value("expectedVersion"));
    problem(leaders(w, g1, 0, c), 409, STALE).andExpect(jsonPath("$.version").value(1));
    problem(leaders(w, g1, 1, UUID.randomUUID()), 404, MISSING);
    problem(leaders(w, g1, 1, gone), 409, "CONFLICT")
        .andExpect(jsonPath("$.reason").value("LEADER_NOT_MEMBER"))
        .andExpect(jsonPath("$.participantIds.length()").value(1));
    problem(leaders(w, UUID.randomUUID().toString(), 0, a), 404, MISSING);

    // Naming someone else in one request clears the old leader.
    JsonNode swapped = json.readTree(ok(leaders(w, g1, 1, b)));
    assertThat(swapped.get("group").get("version").asInt()).isEqualTo(2);
    assertThat(swapped.get("leaderIds").get(0).asString()).isEqualTo(b.toString());
    JsonNode after = board(w);
    assertThat(item(after.get("participants"), a).get("leader").asBoolean()).isFalse();
    assertThat(item(after.get("participants"), b).get("leader").asBoolean()).isTrue();
    List<Map<String, Object>> leaderLogs =
        jdbc.queryForList(
            "SELECT participant_id, leader_before, leader_after FROM group_assignment_logs"
                + " WHERE event_id = ? AND cause = 'LEADER' ORDER BY seq",
            w.eventId);
    assertThat(leaderLogs).hasSize(3);
    assertThat(leaderLogs.get(1).get("participant_id")).isEqualTo(a);
    assertThat(leaderLogs.get(1).get("leader_after")).isEqualTo(false);
    assertThat(leaderLogs.get(2).get("participant_id")).isEqualTo(b);
    assertThat(leaderLogs.get(2).get("leader_after")).isEqualTo(true);

    // A leader of another group is a separate mark.
    ok(leaders(w, g2, 0, outsider));
    JsonNode cleared = json.readTree(ok(leaders(w, g1, 2)));
    assertThat(cleared.get("leaderIds").size()).isZero();
    assertThat(cleared.get("group").get("version").asInt()).isEqualTo(3);
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM group_assignments WHERE event_id = ? AND leader",
                Integer.class,
                w.eventId))
        .isEqualTo(1);
  }

  @Test
  void appointingLeadersMakesANumberedGroupForEachInOneRequest() throws Exception {
    World w = world();
    String g1 = createGroup(w, "1조");
    createGroup(w, "청년부");
    UUID a = w.participant("가", "010-6100-0001", "94");
    UUID b = w.participant("나", "010-6100-0002", "95");
    UUID c = w.participant("다", "010-6100-0003", "96");
    UUID d = w.participant("라", "010-6100-0004", "97");
    UUID gone = w.participant("바", "010-6100-0006", "99");
    assign(w, change(b, null, g1), change(d, null, g1));
    ok(leaders(w, g1, 0, d));
    ok(deputy(w, g1, 1, d, b));
    w.withdraw(gone);
    long version = boardVersion(w);

    // Validation, then a stale board, then the people.
    problem(appoint(w, version), 400, BAD)
        .andExpect(jsonPath("$.errors[0].field").value("participantIds"));
    problem(appoint(w, version, a, a), 400, BAD)
        .andExpect(jsonPath("$.errors[0].field").value("participantIds"));
    problem(write(post(groupsPath(w) + "/leaders"), w.owner, "{\"participantIds\":[]}"), 400, BAD);
    problem(appoint(w, version - 1, a), 409, STALE)
        .andExpect(jsonPath("$.boardVersion").value(version));
    problem(appoint(w, version, a, UUID.randomUUID()), 404, MISSING);
    problem(appoint(w, version, a, gone), 409, "INVALID_STATE_TRANSITION")
        .andExpect(jsonPath("$.reason").value("APPLICATION_NOT_SUBMITTED"));
    problem(appoint(w, version, a, d), 409, "CONFLICT")
        .andExpect(jsonPath("$.reason").value("ALREADY_LEADER"))
        .andExpect(jsonPath("$.participantIds[0]").value(d.toString()));
    assertThat(boardVersion(w)).isEqualTo(version);

    // a was unassigned, b was the deputy of 1조, c too: three groups, one board version.
    JsonNode result = json.readTree(created(appoint(w, version, a, b, c)));
    assertThat(result.propertyNames()).containsExactly("groups", "boardVersion");
    assertThat(result.get("boardVersion").asLong()).isEqualTo(version + 1);
    List<String> names = new ArrayList<>();
    for (JsonNode group : result.get("groups")) {
      names.add(group.get("name").asString());
    }
    // Two groups exist ("1조", "청년부"): the new ones take positions 3–5 and their numbers.
    assertThat(names).containsExactly("3조", "4조", "5조");

    JsonNode after = board(w);
    assertThat(after.get("groups").size()).isEqualTo(5);
    for (int i = 0; i < 3; i++) {
      String groupId = result.get("groups").get(i).get("groupId").asString();
      UUID leader = List.of(a, b, c).get(i);
      JsonNode person = item(after.get("participants"), leader);
      assertThat(person.get("groupId").asString()).isEqualTo(groupId);
      assertThat(person.get("leader").asBoolean()).isTrue();
      assertThat(person.get("deputy").asBoolean()).isFalse();
      assertThat(members(after, groupId)).containsExactly(leader);
    }
    // 1조 keeps its leader and loses the deputy who left; its version moved.
    assertThat(item(after.get("participants"), d).get("leader").asBoolean()).isTrue();
    assertThat(members(after, g1)).containsExactly(d);
    assertThat(groupVersion(w, g1)).isEqualTo(3);
    assertThat(
            jdbc.queryForList(
                "SELECT cause FROM group_assignment_logs WHERE event_id = ? AND participant_id = ?"
                    + " ORDER BY seq",
                String.class,
                w.eventId,
                b))
        .containsExactly("MOVE", "DEPUTY", "MOVE", "LEADER");
    // Auto assignment is now possible (every group has a leader): "청년부" still has none.
    assertThat(after.get("groups").get(1).get("name").asString()).isEqualTo("청년부");
  }

  @Test
  void autoAssignNeverMovesOrChangesLeadersAndDeputies() throws Exception {
    World w = world();
    UUID l1 = w.participant("가", "010-6400-0001", "94");
    UUID l2 = w.participant("나", "010-6400-0002", "95");
    UUID d1 = w.participant("다", "010-6400-0003", "96");
    UUID d2 = w.participant("라", "010-6400-0004", "97");
    List<UUID> rest = new ArrayList<>();
    for (int i = 0; i < 6; i++) {
      rest.add(w.participant("조원" + i, "010-6400-01" + i + "0", "9" + i));
    }
    JsonNode made = json.readTree(created(appoint(w, boardVersion(w), l1, l2)));
    String g1 = made.get("groups").get(0).get("groupId").asString();
    String g2 = made.get("groups").get(1).get("groupId").asString();
    assign(w, change(d1, null, g1), change(d2, null, g2));
    ok(deputy(w, g1, 1, l1, d1));
    ok(deputy(w, g2, 1, l2, d2));

    // The screen's 자동 편성 (no AI key in tests: the rule distribution).
    String body = json.writeValueAsString(Map.of("expectedBoardVersion", boardVersion(w)));
    JsonNode result = json.readTree(ok(write(post(groupsPath(w) + "/auto-assign"), w.owner, body)));
    assertThat(result.get("placed").asInt()).isEqualTo(6);
    assertRoles(w, g1, g2, l1, l2, d1, d2);

    // Even a plan that names them (as a bad model answer could) leaves them where they are.
    UUID late = w.participant("늦은", "010-6400-0900", "99");
    Map<UUID, UUID> plan = new java.util.LinkedHashMap<>();
    plan.put(l1, UUID.fromString(g2));
    plan.put(d2, UUID.fromString(g1));
    plan.put(late, UUID.fromString(g1));
    var written = service.placeUnassigned(w.ownerId, w.eventId, boardVersion(w), plan);
    assertThat(written.changed()).isEqualTo(1);
    assertRoles(w, g1, g2, l1, l2, d1, d2);
    assertThat(item(board(w).get("participants"), late).get("groupId").asString()).isEqualTo(g1);
  }

  /** DEC-126: options go with the run, are kept for the event, and are never broken. */
  @Test
  void autoAssignOptionsAreSavedOnTheBoardAndKept() throws Exception {
    World w = world();
    assertThat(board(w).get("autoOptions").get("gender").asString()).isEqualTo("MIX");
    assertThat(board(w).get("autoOptions").get("leaderAge").asString()).isEqualTo("OFF");
    UUID l1 = w.participant("가", "010-6500-0001", "94");
    UUID l2 = w.participant("나", "010-6500-0002", "95");
    List<UUID> rest = new ArrayList<>();
    for (int i = 0; i < 6; i++) {
      rest.add(w.participant("조원" + i, "010-6500-01" + i + "0", "9" + i));
    }
    UUID unknown = w.participant("모름", "010-6500-0900", "청년");
    JsonNode made = json.readTree(created(appoint(w, boardVersion(w), l1, l2)));
    String g1 = made.get("groups").get(0).get("groupId").asString();

    Map<String, Object> options = new java.util.LinkedHashMap<>();
    options.put("gender", "MIX");
    options.put("leaderAge", "YOUNGER");
    options.put("leaderAgeYears", null);
    options.put("ageSpanYears", null);
    String body =
        json.writeValueAsString(
            Map.of("expectedBoardVersion", boardVersion(w), "options", options));
    JsonNode result = json.readTree(ok(write(post(groupsPath(w) + "/auto-assign"), w.owner, body)));
    // 95 is younger than the 94 leader only; 90–94 have no group; 청년 is no year and goes anywhere.
    assertThat(result.get("placed").asInt()).isEqualTo(2);
    assertThat(result.get("conditionLeft").asInt()).isEqualTo(5);
    assertThat(result.get("apartLeft").asInt()).isZero(); // the OWNER holds the pair key
    JsonNode people = board(w).get("participants");
    assertThat(item(people, rest.get(5)).get("groupId").asString()).isEqualTo(g1);
    for (int i = 0; i < 5; i++) {
      assertThat(item(people, rest.get(i)).get("groupId").isNull()).isTrue();
    }
    assertThat(item(people, unknown).get("groupId").isNull()).isFalse();

    JsonNode saved = board(w).get("autoOptions");
    assertThat(saved.get("leaderAge").asString()).isEqualTo("YOUNGER");
    assertThat(saved.get("leaderAgeYears").isNull()).isTrue();

    // A bad option is refused before anything is saved.
    options.put("leaderAge", "UP_TO");
    String bad =
        json.writeValueAsString(
            Map.of("expectedBoardVersion", boardVersion(w), "options", options));
    problem(write(post(groupsPath(w) + "/auto-assign"), w.owner, bad), 400, "VALIDATION_FAILED");
    assertThat(board(w).get("autoOptions").get("leaderAge").asString()).isEqualTo("YOUNGER");
  }

  /**
   * DEC-126 §11: 꼭 같은 조 pairs are read and written with GROUP_WRITE and kept by auto assignment.
   */
  @Test
  void togetherPairsAreListedAddedRemovedAndKeptByAutoAssign() throws Exception {
    World w = world();
    UUID l1 = w.participant("가", "010-6600-0001", "94");
    UUID l2 = w.participant("나", "010-6600-0002", "95");
    UUID a = w.participant("다", "010-6600-0003", "96");
    UUID b = w.participant("라", "010-6600-0004", "97");
    UUID c = w.participant("마", "010-6600-0005", "98");
    UUID d = w.participant("바", "010-6600-0006", "99");
    String path = "/api/v1/operator/events/" + w.eventId + "/group-togethers";
    assertThat(json.readTree(ok(get(path).cookie(w.owner))).get("items")).isEmpty();
    JsonNode made =
        json.readTree(
            created(
                write(
                    post(path),
                    w.owner,
                    json.writeValueAsString(Map.of("participantIds", List.of(a, b))))));
    assertThat(made.get("together").asBoolean()).isFalse();
    created(
        write(
            post(path), w.owner, json.writeValueAsString(Map.of("participantIds", List.of(b, c)))));
    problem(
        write(
            post(path), w.owner, json.writeValueAsString(Map.of("participantIds", List.of(b, a)))),
        409,
        "CONFLICT");
    problem(
        write(
            post(path), w.owner, json.writeValueAsString(Map.of("participantIds", List.of(a, a)))),
        400,
        BAD);

    json.readTree(created(appoint(w, boardVersion(w), l1, l2)));
    String body = json.writeValueAsString(Map.of("expectedBoardVersion", boardVersion(w)));
    JsonNode result = json.readTree(ok(write(post(groupsPath(w) + "/auto-assign"), w.owner, body)));
    assertThat(result.get("placed").asInt()).isEqualTo(4);
    assertThat(result.get("togetherLeft").asInt()).isZero();
    JsonNode people = board(w).get("participants");
    String at = item(people, a).get("groupId").asString();
    assertThat(item(people, b).get("groupId").asString()).isEqualTo(at);
    assertThat(item(people, c).get("groupId").asString()).isEqualTo(at);
    assertThat(item(people, d).get("groupId").isNull()).isFalse();

    JsonNode listed = json.readTree(ok(get(path).cookie(w.owner))).get("items");
    assertThat(listed).hasSize(2);
    assertThat(listed.get(0).get("together").asBoolean()).isTrue();
    mvc.perform(write(delete(path + "/" + made.get("togetherId").asString()), w.owner, null))
        .andExpect(status().isNoContent());
    assertThat(json.readTree(ok(get(path).cookie(w.owner))).get("items")).hasSize(1);
  }

  private void assertRoles(World w, String g1, String g2, UUID l1, UUID l2, UUID d1, UUID d2)
      throws Exception {
    JsonNode people = board(w).get("participants");
    for (Object[] row :
        List.of(
            new Object[] {l1, g1, true, false},
            new Object[] {l2, g2, true, false},
            new Object[] {d1, g1, false, true},
            new Object[] {d2, g2, false, true})) {
      JsonNode person = item(people, (UUID) row[0]);
      assertThat(person.get("groupId").asString()).isEqualTo(row[1]);
      assertThat(person.get("leader").asBoolean()).isEqualTo(row[2]);
      assertThat(person.get("deputy").asBoolean()).isEqualTo(row[3]);
    }
  }

  @Test
  void appointedGroupsAreCappedAtTheGroupLimit() throws Exception {
    World w = world();
    for (int i = 0; i < GroupService.GROUPS_MAX - 1; i++) {
      createGroup(w, "조" + i);
    }
    UUID a = w.participant("가", "010-6200-0001", "94");
    UUID b = w.participant("나", "010-6200-0002", "95");
    long version = boardVersion(w);
    problem(appoint(w, version, a, b), 409, "CONFLICT")
        .andExpect(jsonPath("$.reason").value("GROUPS_MAX"));
    created(appoint(w, version, a));
  }

  @Test
  void aLeaderFromOutsideMovesInAndTheDeputyIsAnOptionalMember() throws Exception {
    World w = world();
    String g1 = createGroup(w, "1조");
    String g2 = createGroup(w, "2조");
    UUID a = w.participant("가", "010-6300-0001", "94");
    UUID b = w.participant("나", "010-6300-0002", "95");
    UUID c = w.participant("다", "010-6300-0003", "96");
    UUID e = w.participant("마", "010-6300-0005", "98");
    UUID f = w.participant("바", "010-6300-0006", "99");
    assign(w, change(a, null, g1), change(b, null, g1), change(e, null, g2));
    ok(leaders(w, g2, 0, e));

    // A non-member leader moves to the front of the group; a leader of another group cannot.
    JsonNode moved = json.readTree(ok(leaders(w, g1, 0, c)));
    assertThat(moved.get("leaderIds").get(0).asString()).isEqualTo(c.toString());
    assertThat(moved.get("deputyIds").size()).isZero();
    JsonNode board = board(w);
    assertThat(members(board, g1)).containsExactly(c, a, b);
    assertThat(item(board.get("participants"), c).get("leader").asBoolean()).isTrue();
    problem(leaders(w, g1, 1, e), 409, "CONFLICT")
        .andExpect(jsonPath("$.reason").value("ALREADY_LEADER"));

    // Deputy: a member, not the leader, at most one.
    problem(deputy(w, g1, 1, c, f), 409, "CONFLICT")
        .andExpect(jsonPath("$.reason").value("DEPUTY_NOT_MEMBER"));
    problem(deputy(w, g1, 1, c, c), 400, BAD)
        .andExpect(jsonPath("$.errors[0].field").value("deputyIds"));
    problem(
            write(
                put(groupPath(w, g1) + "/leaders"),
                w.owner,
                json.writeValueAsString(
                    Map.of(
                        "participantIds", List.of(c.toString()),
                        "deputyIds", List.of(a.toString(), b.toString()),
                        "expectedVersion", 1))),
            400,
            BAD)
        .andExpect(jsonPath("$.errors[0].field").value("deputyIds"));
    JsonNode withDeputy = json.readTree(ok(deputy(w, g1, 1, c, a)));
    assertThat(withDeputy.get("deputyIds").get(0).asString()).isEqualTo(a.toString());
    assertThat(withDeputy.get("group").get("version").asInt()).isEqualTo(2);

    // Without deputyIds the deputy stays; releasing the leader keeps the group and its members.
    JsonNode released = json.readTree(ok(leaders(w, g1, 2)));
    assertThat(released.get("leaderIds").size()).isZero();
    assertThat(released.get("deputyIds").get(0).asString()).isEqualTo(a.toString());
    board = board(w);
    assertThat(members(board, g1)).containsExactly(c, a, b);
    assertThat(item(board.get("participants"), a).get("deputy").asBoolean()).isTrue();

    // The deputy made leader loses the deputy mark in the same request; swap works both ways.
    ok(leaders(w, g1, 3, a));
    board = board(w);
    assertThat(item(board.get("participants"), a).get("leader").asBoolean()).isTrue();
    assertThat(item(board.get("participants"), a).get("deputy").asBoolean()).isFalse();
    ok(deputy(w, g1, 4, a, c));
    ok(deputy(w, g1, 5, c, a));
    board = board(w);
    assertThat(item(board.get("participants"), c).get("leader").asBoolean()).isTrue();
    assertThat(item(board.get("participants"), a).get("deputy").asBoolean()).isTrue();

    // Moving the deputy out clears the mark, like the leader.
    assign(w, change(a, g1, g2));
    board = board(w);
    assertThat(item(board.get("participants"), a).get("deputy").asBoolean()).isFalse();
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM group_assignments WHERE event_id = ? AND deputy",
                Integer.class,
                w.eventId))
        .isZero();
    List<Map<String, Object>> history =
        jdbc.queryForList(
            "SELECT deputy_before, deputy_after FROM group_assignment_logs"
                + " WHERE event_id = ? AND participant_id = ? AND cause = 'MOVE' ORDER BY seq",
            w.eventId,
            a);
    assertThat(history.get(history.size() - 1).get("deputy_before")).isEqualTo(true);
  }

  @Test
  void assignmentsKeepMemberOrderAndPlaceArrivalsBeforeTheGivenMember() throws Exception {
    World w = world();
    String g1 = createGroup(w, "1조");
    String g2 = createGroup(w, "2조");
    UUID a = w.participant("가", "010-6100-0001", "94");
    UUID b = w.participant("나", "010-6100-0002", "95");
    UUID c = w.participant("다", "010-6100-0003", "96");
    UUID d = w.participant("라", "010-6100-0004", "97");
    UUID e = w.participant("마", "010-6100-0005", "98");

    // New members go to the end in request order, not by name.
    assign(w, change(c, null, g1), change(a, null, g1));
    assertThat(members(board(w), g1)).containsExactly(c, a);
    assign(w, change(b, null, g1));
    assertThat(members(board(w), g1)).containsExactly(c, a, b);

    // beforeParticipantId puts arrivals in front of that member, several in request order.
    assign(w, placed(d, null, g1, a), placed(e, null, g1, a));
    assertThat(members(board(w), g1)).containsExactly(c, d, e, a, b);

    // An anchor that is not in the target group means the end.
    assign(w, placed(c, g1, g2, null));
    assign(w, placed(a, g1, g2, b));
    assertThat(members(board(w), g2)).containsExactly(c, a);
    assertThat(members(board(w), g1)).containsExactly(d, e, b);

    // Already applied with an anchor changes nothing.
    long version = boardVersion(w);
    JsonNode again = assign(w, placed(a, g1, g2, c));
    assertThat(again.get("alreadyApplied").asInt()).isEqualTo(1);
    assertThat(again.get("boardVersion").asLong()).isEqualTo(version);
    assertThat(members(board(w), g2)).containsExactly(c, a);

    problem(
            assignRequest(
                w,
                "{\"participantId\":\""
                    + b
                    + "\",\"fromGroupId\":\""
                    + g1
                    + "\",\"toGroupId\":\""
                    + g2
                    + "\",\"beforeParticipantId\":\"nope\"}"),
            400,
            BAD)
        .andExpect(jsonPath("$.errors[0].field").value("changes"));
  }

  @Test
  void memberOrderReordersOneGroupAndRefusesWhenSomeoneMovedMeanwhile() throws Exception {
    World w = world();
    String g1 = createGroup(w, "1조");
    String g2 = createGroup(w, "2조");
    UUID a = w.participant("가", "010-6200-0001", "94");
    UUID b = w.participant("나", "010-6200-0002", "95");
    UUID c = w.participant("다", "010-6200-0003", "96");
    UUID gone = w.participant("철회", "010-6200-0004", "97");
    UUID other = w.participant("라", "010-6200-0005", "98");
    assign(
        w,
        change(a, null, g1),
        change(gone, null, g1),
        change(b, null, g1),
        change(c, null, g1),
        change(other, null, g2));
    w.withdraw(gone);
    ok(leaders(w, g1, 0, a));
    int groupVersion = groupVersion(w, g1);
    long version = boardVersion(w);

    JsonNode out = json.readTree(ok(memberOrder(w, g1, c, a, b)));
    assertThat(out.propertyNames()).containsExactly("boardVersion");
    assertThat(out.get("boardVersion").asLong()).isEqualTo(version + 1);
    JsonNode b1 = board(w);
    assertThat(members(b1, g1)).containsExactly(c, a, b);
    assertThat(item(b1.get("participants"), a).get("leader").asBoolean()).isTrue();
    assertThat(groupVersion(w, g1)).isEqualTo(groupVersion);
    // The withdrawn row goes after the active members.
    assertThat(
            jdbc.queryForObject(
                "SELECT position FROM group_assignments WHERE event_id = ? AND participant_id = ?",
                Integer.class,
                w.eventId,
                gone))
        .isEqualTo(3);

    JsonNode same = json.readTree(ok(memberOrder(w, g1, c, a, b)));
    assertThat(same.get("boardVersion").asLong()).isEqualTo(version + 1);

    // Missing, extra, or another group's member: nothing is saved.
    problem(memberOrder(w, g1, c, a), 409, STALE)
        .andExpect(jsonPath("$.conflicts[0].participantId").value(b.toString()))
        .andExpect(jsonPath("$.conflicts[0].currentGroupId").value(g1))
        .andExpect(jsonPath("$.boardVersion").value(version + 1));
    problem(memberOrder(w, g1, a, b, c, other), 409, STALE)
        .andExpect(jsonPath("$.conflicts[0].participantId").value(other.toString()))
        .andExpect(jsonPath("$.conflicts[0].currentGroupId").value(g2));
    problem(memberOrder(w, g1, a, a, b, c), 400, BAD)
        .andExpect(jsonPath("$.errors[0].field").value("participantIds"));
    problem(memberOrder(w, UUID.randomUUID().toString(), a), 404, MISSING);
    assertThat(members(board(w), g1)).containsExactly(c, a, b);
    assertThat(boardVersion(w)).isEqualTo(version + 1);
  }

  @Test
  void twoOperatorsMovingAtOnceKeepBothOrRejectTheStaleOne() throws Exception {
    World w = world();
    String g1 = createGroup(w, "1조");
    String g2 = createGroup(w, "2조");
    UUID a = w.participant("가", "010-7000-0001", "94");
    UUID b = w.participant("나", "010-7000-0002", "95");
    UUID c = w.participant("다", "010-7000-0003", "96");
    UUID managerId = w.operator("Manager", "MANAGER");
    grant(w, managerId, "GROUP_WRITE");
    Cookie manager = login(managerId);
    long start = boardVersion(w);

    List<MvcResult> different =
        race(
            assignRequest(w.owner, w, change(a, null, g1)),
            assignRequest(manager, w, change(b, null, g2)));
    for (MvcResult result : different) {
      assertThat(result.getResponse().getStatus()).isEqualTo(200);
    }
    assertThat(boardVersion(w)).isEqualTo(start + 2);

    List<MvcResult> same =
        race(
            assignRequest(w.owner, w, change(c, null, g1)),
            assignRequest(manager, w, change(c, null, g2)));
    List<Integer> statuses = new ArrayList<>();
    for (MvcResult result : same) {
      statuses.add(result.getResponse().getStatus());
    }
    assertThat(statuses).containsExactlyInAnyOrder(200, 409);
    assertThat(boardVersion(w)).isEqualTo(start + 3);
    assertThat(logCount(w)).isEqualTo(3);
  }

  /**
   * DEC-079 Follow-up 2026-11-20: OWNER and MANAGER write groups by default. STAFF, and a MANAGER
   * with a personal REVOKE, do not.
   */
  @Test
  void resetEmptiesTheWorkingCopyInOneWriteAndMayKeepLeadersOrDeleteGroups() throws Exception {
    World w = world();
    String g1 = createGroup(w, "1조");
    String g2 = createGroup(w, "2조");
    UUID a = w.participant("가", "010-3100-0001", "94");
    UUID b = w.participant("나", "010-3100-0002", "95");
    UUID c = w.participant("다", "010-3100-0003", "96");
    UUID d = w.participant("라", "010-3100-0004", "97");
    assign(w, change(a, null, g1), change(b, null, g1), change(c, null, g2), change(d, null, g2));
    ok(leaders(w, g1, 0, b));
    ok(leaders(w, g2, 0, c));
    int g1Version = groupVersion(w, g1);
    int logs = logCount(w);

    // Body first, then a stale board saves nothing.
    problem(reset(w, "{\"expectedBoardVersion\":0}"), 400, BAD);
    problem(reset(w, "{\"expectedBoardVersion\":0,\"scope\":\"EVERYTHING\"}"), 400, BAD);
    problem(
        reset(w, "{\"expectedBoardVersion\":0,\"scope\":\"PEOPLE\",\"keepLeaders\":\"yes\"}"),
        400,
        BAD);
    long version = boardVersion(w);
    problem(reset(w, resetBody(version - 1, "PEOPLE", true)), 409, STALE)
        .andExpect(jsonPath("$.boardVersion").value(version));
    assertThat(assignmentRows(w)).isEqualTo(4);

    // People only, leaders kept: each group keeps its leader at the top.
    JsonNode kept = json.readTree(ok(reset(w, resetBody(version, "PEOPLE", true))));
    assertThat(kept.propertyNames()).containsExactly("unassigned", "deletedGroups", "boardVersion");
    assertThat(kept.get("unassigned").asInt()).isEqualTo(2);
    assertThat(kept.get("deletedGroups").asInt()).isZero();
    assertThat(kept.get("boardVersion").asLong()).isEqualTo(version + 1);
    JsonNode b1 = board(w);
    assertThat(groupIds(b1)).containsExactly(g1, g2);
    assertThat(members(b1, g1)).containsExactly(b);
    assertThat(members(b1, g2)).containsExactly(c);
    assertThat(item(b1.get("participants"), b).get("leader").asBoolean()).isTrue();
    assertThat(item(b1.get("participants"), b).get("position").asInt()).isZero();
    assertThat(item(b1.get("participants"), a).get("groupId").isNull()).isTrue();
    assertThat(groupVersion(w, g1)).isEqualTo(g1Version);
    assertThat(logCount(w)).isEqualTo(logs + 2);

    // Nothing left to take out: no write, same version.
    JsonNode again = json.readTree(ok(reset(w, resetBody(version + 1, "PEOPLE", true))));
    assertThat(again.get("unassigned").asInt()).isZero();
    assertThat(again.get("boardVersion").asLong()).isEqualTo(version + 1);

    // People only, leaders too: groups stay, nobody is in them.
    JsonNode cleared = json.readTree(ok(reset(w, resetBody(version + 1, "PEOPLE", false))));
    assertThat(cleared.get("unassigned").asInt()).isEqualTo(2);
    assertThat(assignmentRows(w)).isZero();
    assertThat(groupIds(board(w))).containsExactly(g1, g2);
    assertThat(groupVersion(w, g1)).isEqualTo(g1Version + 1);
    Map<String, Object> log =
        jdbc.queryForMap(
            "SELECT from_group_id, to_group_id, leader_before, cause FROM group_assignment_logs"
                + " WHERE event_id = ? AND participant_id = ? ORDER BY seq DESC LIMIT 1",
            w.eventId,
            b);
    assertThat(log.get("from_group_id").toString()).isEqualTo(g1);
    assertThat(log.get("to_group_id")).isNull();
    assertThat(log.get("leader_before")).isEqualTo(true);
    assertThat(log.get("cause")).isEqualTo("MOVE");

    // Groups too: keepLeaders does not apply.
    assign(w, change(a, null, g1), change(c, null, g2));
    long before = boardVersion(w);
    JsonNode all = json.readTree(ok(reset(w, resetBody(before, "ALL", true))));
    assertThat(all.get("unassigned").asInt()).isEqualTo(2);
    assertThat(all.get("deletedGroups").asInt()).isEqualTo(2);
    assertThat(all.get("boardVersion").asLong()).isEqualTo(before + 1);
    assertThat(board(w).get("groups").size()).isZero();
    assertThat(assignmentRows(w)).isZero();
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM group_assignment_logs WHERE event_id = ?"
                    + " AND cause = 'GROUP_DELETED'",
                Integer.class,
                w.eventId))
        .isEqualTo(2);

    lifecycle(w.eventId, "ENDED");
    problem(reset(w, resetBody(before + 1, "ALL", false)), 409, "EVENT_ENDED");
  }

  @Test
  void resetKeepsLeadersAndDeputiesTogetherOrClearsBoth() throws Exception {
    World w = world();
    UUID lead = w.participant("가", "010-6500-0001", "94");
    UUID dep = w.participant("나", "010-6500-0002", "95");
    UUID mate = w.participant("다", "010-6500-0003", "96");
    String g1 =
        json.readTree(created(appoint(w, boardVersion(w), lead)))
            .get("groups")
            .get(0)
            .get("groupId")
            .asString();
    assign(w, change(mate, null, g1), change(dep, null, g1));
    ok(deputy(w, g1, 1, lead, dep));

    // keepLeaders: the leader first, then the deputy, both with their marks.
    ok(
        reset(
            w,
            "{\"expectedBoardVersion\":"
                + boardVersion(w)
                + ",\"scope\":\"PEOPLE\",\"keepLeaders\":true}"));
    JsonNode board = board(w);
    assertThat(members(board, g1)).containsExactly(lead, dep);
    assertThat(item(board.get("participants"), lead).get("leader").asBoolean()).isTrue();
    assertThat(item(board.get("participants"), dep).get("deputy").asBoolean()).isTrue();
    assertThat(item(board.get("participants"), mate).get("groupId").isNull()).isTrue();

    // Without it both go, marks cleared and logged.
    ok(
        reset(
            w,
            "{\"expectedBoardVersion\":"
                + boardVersion(w)
                + ",\"scope\":\"PEOPLE\",\"keepLeaders\":false}"));
    board = board(w);
    assertThat(members(board, g1)).isEmpty();
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM group_assignments WHERE event_id = ? AND (leader OR deputy)",
                Integer.class,
                w.eventId))
        .isZero();
    assertThat(
            jdbc.queryForObject(
                "SELECT deputy_before FROM group_assignment_logs WHERE event_id = ?"
                    + " AND participant_id = ? ORDER BY seq DESC LIMIT 1",
                Boolean.class,
                w.eventId,
                dep))
        .isTrue();
  }

  @Test
  void resetLeavesTheLatestPublicationUntilTheNextOne() throws Exception {
    World w = world();
    String g1 = createGroup(w, "1조");
    UUID a = w.participant("가", "010-3200-0001", "94");
    assign(w, change(a, null, g1));
    ok(
        write(
            post(groupsPath(w) + "/publish"),
            w.owner,
            "{\"expectedBoardVersion\":" + boardVersion(w) + ",\"confirmUnassigned\":true}"));

    ok(reset(w, resetBody(boardVersion(w), "ALL", false)));

    JsonNode published = json.readTree(ok(get(groupsPath(w) + "/published").cookie(w.owner)));
    assertThat(published.get("groups").size()).isEqualTo(1);
    assertThat(board(w).get("publication").get("hasUnpublishedChanges").asBoolean()).isTrue();
  }

  @Test
  void groupWriteIsOwnerAndManagerByDefaultAndSpaceOwnerOrAdminMayRead() throws Exception {
    World w = world();
    String g1 = createGroup(w, "1조");
    UUID p = w.participant(NAME, PHONE, "94");
    UUID revokedManagerId = w.operator("Revoked manager", "MANAGER");
    revoke(w, revokedManagerId, "GROUP_WRITE");

    for (UUID operatorId : List.of(w.operator("STAFF", "STAFF"), revokedManagerId)) {
      Cookie operator = login(operatorId);
      problem(get(boardPath(w)).cookie(operator), 403, "FORBIDDEN");
      problem(write(post(groupsPath(w)), operator, "{\"name\":\"x\"}"), 403, "FORBIDDEN");
      problem(write(post(groupsPath(w)), operator, "{}"), 403, "FORBIDDEN");
      problem(rename(operator, w, g1, "x", 0), 403, "FORBIDDEN");
      problem(
          write(delete(groupPath(w, g1) + "?expectedVersion=0"), operator, null), 403, "FORBIDDEN");
      problem(write(put(groupsPath(w) + "/order"), operator, "{}"), 403, "FORBIDDEN");
      problem(assignRequest(operator, w, change(p, null, g1)), 403, "FORBIDDEN");
      problem(leaders(operator, w, g1, 0), 403, "FORBIDDEN");
    }

    UUID grantedId = w.operator("Granted", "STAFF");
    grant(w, grantedId, "GROUP_WRITE");
    Cookie granted = login(grantedId);
    ok(get(boardPath(w)).cookie(granted));
    assertThat(assignRequestOk(granted, w, change(p, null, g1)).get("changed").asInt())
        .isEqualTo(1);

    Cookie manager = login(w.operator("Manager", "MANAGER"));
    ok(get(boardPath(w)).cookie(manager));
    assertThat(assignRequestOk(manager, w, change(p, g1, null)).get("changed").asInt())
        .isEqualTo(1);
    assertThat(assignRequestOk(manager, w, change(p, null, g1)).get("changed").asInt())
        .isEqualTo(1);

    for (String spaceRole : List.of("ADMIN", "OWNER")) {
      UUID id = user(spaceRole);
      member(w.spaceId, id, spaceRole);
      Cookie session = login(id);
      JsonNode read = json.readTree(ok(get(boardPath(w)).cookie(session)));
      assertThat(read.get("participants").size()).isEqualTo(1);
      problem(write(post(groupsPath(w)), session, "{\"name\":\"y\"}"), 403, "FORBIDDEN");
      problem(assignRequest(session, w, change(p, g1, null)), 403, "FORBIDDEN");
    }
    UUID memberId = user("Member");
    member(w.spaceId, memberId, "MEMBER");
    problem(get(boardPath(w)).cookie(login(memberId)), 403, "FORBIDDEN");

    World elsewhere = world();
    problem(get(boardPath(w)).cookie(elsewhere.owner), 404, MISSING);
    problem(write(post(groupsPath(w)), elsewhere.owner, "{\"name\":\"z\"}"), 404, MISSING);
    problem(assignRequest(elsewhere.owner, w, change(p, g1, null)), 404, MISSING);
    problem(rename(w, createGroup(elsewhere, "남의 조"), "x", 0), 404, MISSING);
    problem(
        get("/api/v1/operator/events/" + UUID.randomUUID() + "/group-board").cookie(w.owner),
        404,
        MISSING);
  }

  /** 간단히 보기 인적사항의 연락처 (#956): one person, contact permission, one audit row. */
  @Test
  void contactSendsOnePhoneWithContactPermissionAndWritesOneAuditRow() throws Exception {
    World w = world();
    UUID p = w.participant("가나", PHONE, "94");
    UUID withdrawn = w.participant("철회자", "010-1000-0009", "97");
    w.withdraw(withdrawn);

    // The board itself never carries a phone.
    assertThat(ok(get(boardPath(w)).cookie(w.owner))).doesNotContain(PHONE);

    int audits = contactAudits(w);
    JsonNode read = json.readTree(ok(get(contactPath(w, p)).cookie(w.owner)));
    assertThat(read.propertyNames()).containsExactly("phone");
    assertThat(read.get("phone").asString()).isEqualTo(PHONE);
    assertThat(contactAudits(w)).isEqualTo(audits + 1);
    assertThat(
            jdbc.queryForObject(
                "SELECT detail::text FROM audit_logs WHERE event_id = ?"
                    + " AND action = 'APPLICANT_CONTACTS_VIEWED'"
                    + " ORDER BY occurred_at DESC, id DESC LIMIT 1",
                String.class,
                w.eventId))
        .contains("\"participantId\": \"" + p + "\"")
        .doesNotContain(PHONE);

    // Board access without contact permission: 403 and nothing written.
    UUID staffId = w.operator("Staff", "STAFF");
    grant(w, staffId, "GROUP_WRITE");
    Cookie staff = login(staffId);
    ok(get(boardPath(w)).cookie(staff));
    problem(get(contactPath(w, p)).cookie(staff), 403, "FORBIDDEN");
    assertThat(contactAudits(w)).isEqualTo(audits + 1);
    grant(w, staffId, "PARTICIPANT_CONTACT_READ");
    assertThat(json.readTree(ok(get(contactPath(w, p)).cookie(staff))).get("phone").asString())
        .isEqualTo(PHONE);

    // Contact permission without board access is not enough either.
    UUID readerId = w.operator("Reader", "STAFF");
    grant(w, readerId, "PARTICIPANT_CONTACT_READ");
    problem(get(contactPath(w, p)).cookie(login(readerId)), 403, "FORBIDDEN");

    // Withdrawn, unknown, or another event's person: 404.
    problem(get(contactPath(w, withdrawn)).cookie(w.owner), 404, MISSING);
    problem(get(contactPath(w, UUID.randomUUID())).cookie(w.owner), 404, MISSING);
    World elsewhere = world();
    UUID other = elsewhere.participant("다라", "010-2000-0001", "95");
    problem(get(contactPath(w, other)).cookie(w.owner), 404, MISSING);
    problem(get(contactPath(w, p)).cookie(elsewhere.owner), 404, MISSING);
  }

  @Test
  void endedAndArchivedEventsBlockWritesButNotTheBoard() throws Exception {
    World w = world();
    String g1 = createGroup(w, "1조");
    UUID p = w.participant(NAME, PHONE, "94");

    lifecycle(w.eventId, "DRAFT");
    String g2 = createGroup(w, "2조");
    assign(w, change(p, null, g1));

    for (String[] state :
        List.of(
            new String[] {"ENDED", "EVENT_ENDED"}, new String[] {"ARCHIVED", "EVENT_ARCHIVED"})) {
      lifecycle(w.eventId, state[0]);
      problem(write(post(groupsPath(w)), w.owner, "{\"name\":\"3조\"}"), 409, state[1]);
      problem(rename(w, g1, "x", 0), 409, state[1]);
      problem(write(delete(groupPath(w, g1) + "?expectedVersion=0"), w.owner, null), 409, state[1]);
      problem(
          write(
              put(groupsPath(w) + "/order"),
              w.owner,
              "{\"groupIds\":[\"" + g2 + "\",\"" + g1 + "\"]}"),
          409,
          state[1]);
      problem(assignRequest(w, change(p, g1, g2)), 409, state[1]);
      problem(assignRequest(w, change(p, g1, g1)), 409, state[1]);
      problem(leaders(w, g1, 0, p), 409, state[1]);
      // The body is checked before the state.
      problem(write(post(groupsPath(w)), w.owner, "{}"), 400, BAD);
      JsonNode b = board(w);
      assertThat(b.get("eventStatus").asString()).isEqualTo(state[0]);
      assertThat(item(b.get("participants"), p).get("groupId").asString()).isEqualTo(g1);
    }
    // Missing targets come after the state.
    problem(rename(w, UUID.randomUUID().toString(), "x", 0), 409, "EVENT_ARCHIVED");
  }

  @Test
  void historyAuditAndLogsCarryNoNamePhoneOrAnswer() throws Exception {
    ListAppender<ILoggingEvent> logs = new ListAppender<>();
    logs.start();
    Logger app = (Logger) LoggerFactory.getLogger("app.scene");
    app.addAppender(logs);
    try {
      World w = world();
      UUID cell = w.preset("CELL", "SHORT_TEXT", "{}");
      UUID p = w.participant(NAME, PHONE, "94");
      w.answer(p, cell, "{\"text\":\"" + SECRET_CELL + "\"}");
      int audits = auditCount(w.eventId);
      String g1 = createGroup(w, "1조");
      String g2 = createGroup(w, "2조");
      assign(w, change(p, null, g1));
      ok(leaders(w, g1, 0, p));
      assign(w, change(p, g1, g2));
      problem(assignRequest(w, change(p, g1, null)), 409, STALE);
      ok(write(delete(groupPath(w, g2) + "?expectedVersion=0"), w.owner, null));

      assertThat(auditCount(w.eventId)).isEqualTo(audits);
      String history =
          String.join(
              "\n",
              jdbc.queryForList(
                  "SELECT row_to_json(l)::text FROM group_assignment_logs l WHERE event_id = ?",
                  String.class,
                  w.eventId));
      assertThat(history).contains(p.toString());
      assertThat(history).doesNotContain(NAME).doesNotContain(PHONE).doesNotContain(SECRET_CELL);
      for (ILoggingEvent logged : logs.list) {
        assertThat(logged.getFormattedMessage())
            .doesNotContain(NAME)
            .doesNotContain(PHONE)
            .doesNotContain(SECRET_CELL);
      }
    } finally {
      app.detachAppender(logs);
    }
  }

  private List<MvcResult> race(
      MockHttpServletRequestBuilder first, MockHttpServletRequestBuilder second) throws Exception {
    CountDownLatch start = new CountDownLatch(1);
    ExecutorService pool = Executors.newFixedThreadPool(2);
    try {
      List<Future<MvcResult>> futures = new ArrayList<>();
      for (MockHttpServletRequestBuilder request : List.of(first, second)) {
        Callable<MvcResult> call =
            () -> {
              start.await();
              return mvc.perform(request).andReturn();
            };
        futures.add(pool.submit(call));
      }
      start.countDown();
      List<MvcResult> results = new ArrayList<>();
      for (Future<MvcResult> future : futures) {
        results.add(future.get(30, TimeUnit.SECONDS));
      }
      return results;
    } finally {
      pool.shutdownNow();
    }
  }

  private JsonNode board(World w) throws Exception {
    return json.readTree(ok(get(boardPath(w)).cookie(w.owner)));
  }

  private long boardVersion(World w) throws Exception {
    return board(w).get("boardVersion").asLong();
  }

  private int groupVersion(World w, String groupId) throws Exception {
    for (JsonNode group : board(w).get("groups")) {
      if (group.get("groupId").asString().equals(groupId)) {
        return group.get("version").asInt();
      }
    }
    throw new AssertionError("group is not on the board");
  }

  private String createGroup(World w, String name) throws Exception {
    String body = json.writeValueAsString(Map.of("name", name));
    return json.readTree(created(write(post(groupsPath(w)), w.owner, body)))
        .get("group")
        .get("groupId")
        .asString();
  }

  private MockHttpServletRequestBuilder rename(World w, String groupId, String name, int version) {
    return rename(w.owner, w, groupId, name, version);
  }

  private MockHttpServletRequestBuilder rename(
      Cookie session, World w, String groupId, String name, int version) {
    String body = json.writeValueAsString(Map.of("name", name, "expectedVersion", version));
    return write(patch(groupPath(w, groupId)), session, body);
  }

  private MockHttpServletRequestBuilder leaders(World w, String groupId, int version, UUID... ids) {
    return leaders(w.owner, w, groupId, version, ids);
  }

  private MockHttpServletRequestBuilder leaders(
      Cookie session, World w, String groupId, int version, UUID... ids) {
    List<String> list = new ArrayList<>();
    for (UUID id : ids) {
      list.add(id.toString());
    }
    String body =
        json.writeValueAsString(Map.of("participantIds", list, "expectedVersion", version));
    return write(put(groupPath(w, groupId) + "/leaders"), session, body);
  }

  private MockHttpServletRequestBuilder deputy(
      World w, String groupId, int version, UUID leader, UUID deputy) {
    String body =
        json.writeValueAsString(
            Map.of(
                "participantIds",
                List.of(leader.toString()),
                "deputyIds",
                List.of(deputy.toString()),
                "expectedVersion",
                version));
    return write(put(groupPath(w, groupId) + "/leaders"), w.owner, body);
  }

  private MockHttpServletRequestBuilder appoint(World w, long boardVersion, UUID... ids) {
    List<String> list = new ArrayList<>();
    for (UUID id : ids) {
      list.add(id.toString());
    }
    String body =
        json.writeValueAsString(
            Map.of("participantIds", list, "expectedBoardVersion", boardVersion));
    return write(post(groupsPath(w) + "/leaders"), w.owner, body);
  }

  private MockHttpServletRequestBuilder memberOrder(World w, String groupId, UUID... ids) {
    List<String> list = new ArrayList<>();
    for (UUID id : ids) {
      list.add(id.toString());
    }
    String body = json.writeValueAsString(Map.of("participantIds", list));
    return write(put(groupPath(w, groupId) + "/members/order"), w.owner, body);
  }

  /** Active members of the group in board order: position, then participant id. */
  private static List<UUID> members(JsonNode board, String groupId) {
    List<JsonNode> in = new ArrayList<>();
    for (JsonNode p : board.get("participants")) {
      if (!p.get("groupId").isNull() && groupId.equals(p.get("groupId").asString())) {
        in.add(p);
      }
    }
    in.sort(
        Comparator.comparingInt((JsonNode p) -> p.get("position").asInt())
            .thenComparing(p -> p.get("participantId").asString()));
    List<UUID> out = new ArrayList<>();
    for (JsonNode p : in) {
      out.add(UUID.fromString(p.get("participantId").asString()));
    }
    return out;
  }

  private MockHttpServletRequestBuilder reset(World w, String body) {
    return write(post(groupsPath(w) + "/reset"), w.owner, body);
  }

  private static String resetBody(long boardVersion, String scope, boolean keepLeaders) {
    return "{\"expectedBoardVersion\":"
        + boardVersion
        + ",\"scope\":\""
        + scope
        + "\",\"keepLeaders\":"
        + keepLeaders
        + "}";
  }

  private JsonNode assign(World w, String... changes) throws Exception {
    return assignRequestOk(w.owner, w, changes);
  }

  private JsonNode assignRequestOk(Cookie session, World w, String... changes) throws Exception {
    return json.readTree(ok(assignRequest(session, w, changes)));
  }

  private MockHttpServletRequestBuilder assignRequest(World w, String... changes) {
    return assignRequest(w.owner, w, changes);
  }

  private MockHttpServletRequestBuilder assignRequest(Cookie session, World w, String... changes) {
    return write(
        post("/api/v1/operator/events/" + w.eventId + "/group-assignments"),
        session,
        "{\"changes\":[" + String.join(",", changes) + "]}");
  }

  private static String change(UUID participantId, String from, String to) {
    return "{\"participantId\":\""
        + participantId
        + "\",\"fromGroupId\":"
        + quoted(from)
        + ",\"toGroupId\":"
        + quoted(to)
        + "}";
  }

  private static String placed(UUID participantId, String from, String to, UUID before) {
    return "{\"participantId\":\""
        + participantId
        + "\",\"fromGroupId\":"
        + quoted(from)
        + ",\"toGroupId\":"
        + quoted(to)
        + ",\"beforeParticipantId\":"
        + quoted(before == null ? null : before.toString())
        + "}";
  }

  private static String quoted(String value) {
    return value == null ? "null" : "\"" + value + "\"";
  }

  private static String options(String... idAndLabel) {
    List<String> items = new ArrayList<>();
    for (int i = 0; i < idAndLabel.length; i += 2) {
      items.add(
          "{\"optionId\":\""
              + idAndLabel[i]
              + "\",\"label\":\""
              + idAndLabel[i + 1]
              + "\",\"group\":null,\"hidden\":false,\"showWhen\":null}");
    }
    return "{\"options\":["
        + String.join(",", items)
        + "],\"allowOther\":false,\"display\":\"LIST\"}";
  }

  private static JsonNode item(JsonNode list, UUID participantId) {
    for (JsonNode item : list) {
      if (item.get("participantId").asString().equals(participantId.toString())) {
        return item;
      }
    }
    throw new AssertionError("participant is not on the board");
  }

  private static List<String> names(JsonNode list) {
    List<String> names = new ArrayList<>();
    for (JsonNode item : list) {
      names.add(item.get("name").asString());
    }
    return names;
  }

  private static String order(String... groupIds) {
    return "{\"groupIds\":[\"" + String.join("\",\"", groupIds) + "\"]}";
  }

  private static List<String> groupIds(JsonNode board) {
    List<String> ids = new ArrayList<>();
    for (JsonNode group : board.get("groups")) {
      ids.add(group.get("groupId").asString());
    }
    return ids;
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

  private ResultActions problem(MockHttpServletRequestBuilder request, int httpStatus, String code)
      throws Exception {
    String requestId = "req-" + UUID.randomUUID();
    return mvc.perform(request.header("X-Request-Id", requestId))
        .andExpect(status().is(httpStatus))
        .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
        .andExpect(jsonPath("$.code").value(code))
        .andExpect(jsonPath("$.traceId").value(requestId))
        .andExpect(header().string("X-Request-Id", requestId));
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

  /** A space with an ACTIVE event created by its owner, plus a form with the 또래 question. */
  private World world() throws Exception {
    UUID spaceId = UUID.randomUUID();
    jdbc.update("INSERT INTO spaces (id, name) VALUES (?, 'Home')", spaceId);
    UUID ownerId = user("Owner");
    member(spaceId, ownerId, "OWNER");
    Cookie owner = login(ownerId);
    String created =
        mvc.perform(
                post("/api/v1/operator/spaces/" + spaceId + "/events")
                    .cookie(owner, csrf())
                    .header(CSRF_HEADER, CSRF)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"name\":\"수련회\"}"))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    UUID eventId = UUID.fromString(json.readTree(created).get("eventId").asString());
    lifecycle(eventId, "ACTIVE");
    UUID formId =
        jdbc.queryForList("SELECT id FROM forms WHERE event_id = ?", UUID.class, eventId).stream()
            .findFirst()
            .orElse(null);
    if (formId == null) {
      formId = UUID.randomUUID();
      jdbc.update(
          "INSERT INTO forms (id, space_id, event_id) VALUES (?, ?, ?)", formId, spaceId, eventId);
    }
    UUID cohortField =
        jdbc
            .queryForList(
                "SELECT id FROM fields WHERE form_id = ? AND system_key = 'COHORT'",
                UUID.class,
                formId)
            .stream()
            .findFirst()
            .orElse(null);
    if (cohortField == null) {
      cohortField = UUID.randomUUID();
      jdbc.update(
          """
          INSERT INTO fields (
            id, space_id, event_id, form_id, kind, system_key, label, position, required)
          VALUES (?, ?, ?, ?, 'SYSTEM', 'COHORT', '또래',
            (SELECT coalesce(max(position), -1) + 1 FROM fields WHERE form_id = ?), true)
          """,
          cohortField,
          spaceId,
          eventId,
          formId,
          formId);
    }
    return new World(spaceId, eventId, formId, cohortField, owner, ownerId);
  }

  private void lifecycle(UUID eventId, String status) {
    jdbc.update("UPDATE events SET lifecycle_status = ? WHERE id = ?", status, eventId);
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

  private void revoke(World w, UUID userId, String permission) {
    jdbc.update(
        """
        INSERT INTO event_user_permissions (
          space_id, event_id, user_id, permission, effect, granted_by, granted_at)
        VALUES (?, ?, ?, ?, 'REVOKE', ?, now())
        """,
        w.spaceId,
        w.eventId,
        userId,
        permission,
        w.ownerId);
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

  private static String boardPath(World w) {
    return "/api/v1/operator/events/" + w.eventId + "/group-board";
  }

  private static String contactPath(World w, UUID participantId) {
    return boardPath(w) + "/participants/" + participantId + "/contact";
  }

  private int contactAudits(World w) {
    return jdbc.queryForObject(
        "SELECT count(*) FROM audit_logs WHERE event_id = ? AND action = 'APPLICANT_CONTACTS_VIEWED'",
        Integer.class,
        w.eventId);
  }

  private static String groupsPath(World w) {
    return "/api/v1/operator/events/" + w.eventId + "/groups";
  }

  private static String groupPath(World w, String groupId) {
    return groupsPath(w) + "/" + groupId;
  }

  private int logCount(World w) {
    return jdbc.queryForObject(
        "SELECT count(*) FROM group_assignment_logs WHERE event_id = ?", Integer.class, w.eventId);
  }

  private int assignmentRows(World w) {
    return jdbc.queryForObject(
        "SELECT count(*) FROM group_assignments WHERE event_id = ?", Integer.class, w.eventId);
  }

  private int auditCount(UUID eventId) {
    return jdbc.queryForObject(
        "SELECT count(*) FROM audit_logs WHERE event_id = ?", Integer.class, eventId);
  }

  private final class World {
    final UUID spaceId;
    final UUID eventId;
    final UUID formId;
    final UUID cohortField;
    final Cookie owner;
    final UUID ownerId;
    final Map<UUID, UUID> applications = new LinkedHashMap<>();

    World(UUID spaceId, UUID eventId, UUID formId, UUID cohortField, Cookie owner, UUID ownerId) {
      this.spaceId = spaceId;
      this.eventId = eventId;
      this.formId = formId;
      this.cohortField = cohortField;
      this.owner = owner;
      this.ownerId = ownerId;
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

    /** A generated question of the form with {@code key}. */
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

    void answer(UUID participantId, UUID fieldId, String value) {
      jdbc.update(
          """
          INSERT INTO answers (id, space_id, event_id, application_id, field_id, value)
          VALUES (?, ?, ?, ?, ?, ?::jsonb)
          """,
          UUID.randomUUID(),
          spaceId,
          eventId,
          applications.get(participantId),
          fieldId,
          value);
    }

    void withdraw(UUID participantId) {
      jdbc.update(
          "UPDATE applications SET status = 'WITHDRAWN' WHERE participant_id = ?", participantId);
    }

    /** A participant with one SUBMITTED application. A null cohort stores no 또래 answer. */
    UUID participant(String name, String phone, String cohort) {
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
      if (cohort != null) {
        answer(id, cohortField, "{\"text\":\"" + cohort + "\"}");
      }
      return id;
    }
  }

  private String submittedApplication(UUID participantId) {
    return jdbc.queryForObject(
            "SELECT id FROM applications WHERE participant_id = ? AND status = 'SUBMITTED'",
            UUID.class,
            participantId)
        .toString();
  }
}
