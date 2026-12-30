package app.scene.event.team;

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
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * 팀 (#1273): an event starts with its 준비팀; a team STAFF sees their team's tasks, the schedule and
 * the notices, and nothing of the 준비팀's preparation, on every route.
 */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class TeamHttpIT {

  private static final String OPERATOR_COOKIE = "SCENE_SESSION";
  private static final String CSRF_COOKIE = "XSRF-TOKEN";
  private static final String CSRF_HEADER = "X-XSRF-TOKEN";
  private static final String CSRF = "csrf-token";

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
  void anEventWithoutTeamsListsEveryTaskAsBefore() throws Exception {
    World w = world();
    UUID staff = w.operator("Staff", "STAFF");
    UUID task = w.task(w.owner, "준비팀 일", null);

    JsonNode board = read(teamsPath(w), login(staff));
    assertThat(board.get("myTeamId").isNull()).isTrue();
    assertThat(board.get("items")).isEmpty();
    assertThat(titles(read(tasksPath(w), login(staff)))).containsExactly("준비팀 일");
    JsonNode detail = read(tasksPath(w) + "/" + task, w.owner);
    assertThat(detail.get("teamId").isNull()).isTrue();
  }

  @Test
  void ownerMakesRenamesAndRefusesTheSameName() throws Exception {
    World w = world();
    UUID team = w.team("방송팀");
    problem(write(post(teamsPath(w)), w.owner, "{\"name\":\" 방송팀 \"}"), 409, "CONFLICT");
    problem(write(post(teamsPath(w)), w.owner, "{\"name\":\"  \"}"), 400, "VALIDATION_FAILED");
    JsonNode renamed =
        json.readTree(ok(write(patch(teamsPath(w) + "/" + team), w.owner, "{\"name\":\"미디어팀\"}")));
    assertThat(renamed.get("name").asString()).isEqualTo("미디어팀");

    UUID manager = w.operator("Manager", "MANAGER");
    problem(write(post(teamsPath(w)), login(manager), "{\"name\":\"찬양팀\"}"), 403, "FORBIDDEN");
  }

  @Test
  void aTeamStaffSeesOnlyTheirTeamsTasks() throws Exception {
    World w = world();
    UUID team = w.team("방송팀");
    UUID other = w.team("찬양팀");
    UUID leader = w.operator("방송팀장", "STAFF");
    w.move(leader, team);
    UUID prepTask = w.task(w.owner, "숙소 계약", null);
    UUID otherTask = w.task(w.owner, "찬양 연습", other);
    w.task(w.owner, "음향 점검", team);
    Cookie session = login(leader);

    assertThat(titles(read(tasksPath(w), session))).containsExactly("음향 점검");
    assertThat(titles(read(tasksPath(w) + "?team=" + other, session))).containsExactly("음향 점검");
    problem(get(tasksPath(w) + "/" + prepTask).cookie(session), 404, "RESOURCE_NOT_FOUND");
    problem(get(tasksPath(w) + "/" + otherTask).cookie(session), 404, "RESOURCE_NOT_FOUND");
    problem(
        write(patch(tasksPath(w) + "/" + prepTask), session, "{\"title\":\"x\"}"),
        404,
        "RESOURCE_NOT_FOUND");
    problem(
        write(post(tasksPath(w) + "/" + prepTask + "/complete"), session, "{\"version\":0}"),
        404,
        "RESOURCE_NOT_FOUND");
    problem(write(delete(tasksPath(w) + "/" + prepTask), session, null), 404, "RESOURCE_NOT_FOUND");

    // The team writes its own tasks, and a task it makes is the team's whatever the body says.
    JsonNode made =
        json.readTree(
            created(
                write(
                    post(tasksPath(w)),
                    session,
                    "{\"title\":\"자막 준비\",\"teamId\":\"" + other + "\"}")));
    assertThat(made.get("teamId").asString()).isEqualTo(team.toString());
    UUID mine = UUID.fromString(made.get("taskId").asString());
    ok(write(post(tasksPath(w) + "/" + mine + "/complete"), session, "{\"version\":0}"));
    assertThat(titles(read(tasksPath(w), session))).containsExactlyInAnyOrder("음향 점검", "자막 준비");

    // The 준비팀 list keeps its own tasks; a team's are behind ?team=.
    assertThat(titles(read(tasksPath(w), w.owner))).containsExactly("숙소 계약");
    assertThat(titles(read(tasksPath(w) + "?team=" + team, w.owner)))
        .containsExactlyInAnyOrder("음향 점검", "자막 준비");
  }

  @Test
  void aTeamStaffReachesNothingElseOfThePreparation() throws Exception {
    World w = world();
    UUID team = w.team("방송팀");
    UUID leader = w.operator("방송팀장", "STAFF");
    UUID teammate = w.operator("방송팀원", "STAFF");
    w.operator("준비팀원", "STAFF");
    w.move(leader, team);
    w.move(teammate, team);
    Cookie session = login(leader);

    for (String blocked :
        List.of(
            "/applications/summary",
            "/applications",
            "/check-ins/summary",
            "/history",
            "/overview",
            "/fees",
            "/group-board",
            "/room-board",
            "/ride-board",
            "/meal-counts",
            "/retrospective",
            "/operators/" + w.ownerId + "/permissions")) {
      problem(get(eventPath(w) + blocked).cookie(session), 403, "FORBIDDEN");
    }
    problem(write(post(eventPath(w) + "/task-suggest"), session, "{}"), 403, "FORBIDDEN");

    mvc.perform(get(eventPath(w)).cookie(session)).andExpect(status().isOk());
    mvc.perform(get(eventPath(w) + "/schedule").cookie(session)).andExpect(status().isOk());
    mvc.perform(get(eventPath(w) + "/notices").cookie(session)).andExpect(status().isOk());
    mvc.perform(get(eventPath(w) + "/next-steps").cookie(session)).andExpect(status().isOk());

    JsonNode operators = read(eventPath(w) + "/operators", session);
    List<String> names = new ArrayList<>();
    operators.get("items").forEach(item -> names.add(item.get("displayName").asString()));
    assertThat(names).containsExactlyInAnyOrder("방송팀장", "방송팀원");
    assertThat(operators.get("page").get("totalItems").asLong()).isEqualTo(2);

    JsonNode mine = read(eventPath(w) + "/operators/" + leader + "/permissions", session);
    assertThat(texts(mine.get("effective"))).contains("TASK_WRITE").doesNotContain("CHECKIN_WRITE");

    JsonNode board = read(teamsPath(w), session);
    assertThat(board.get("myTeamId").asString()).isEqualTo(team.toString());
    assertThat(board.get("items")).hasSize(1);
  }

  @Test
  void thePreparationTeamReadsEachTeamAsOneLine() throws Exception {
    World w = world();
    UUID team = w.team("방송팀");
    UUID leader = w.operator("방송팀장", "STAFF");
    w.move(leader, team);
    UUID done = w.task(w.owner, "음향 점검", team);
    UUID late = w.task(w.owner, "자막 준비", team);
    w.task(w.owner, "조명 준비", team);
    jdbc.update("UPDATE tasks SET status = 'DONE' WHERE id = ?", done);
    jdbc.update("UPDATE tasks SET due_date = DATE '2000-01-05' WHERE id = ?", late);

    JsonNode line = read(teamsPath(w), w.owner).get("items").get(0);
    assertThat(line.get("name").asString()).isEqualTo("방송팀");
    assertThat(line.get("done").asInt()).isEqualTo(1);
    assertThat(line.get("total").asInt()).isEqualTo(3);
    assertThat(line.get("members").asInt()).isEqualTo(1);
    assertThat(line.get("overdueSince").asString()).isEqualTo("2000-01-05");
  }

  @Test
  void assigneesStayInsideTheirTeam() throws Exception {
    World w = world();
    UUID team = w.team("방송팀");
    UUID leader = w.operator("방송팀장", "STAFF");
    UUID manager = w.operator("Manager", "MANAGER");
    w.move(leader, team);

    problem(
        write(
            post(tasksPath(w)),
            w.owner,
            "{\"title\":\"a\",\"primaryAssigneeUserId\":\"" + leader + "\"}"),
        400,
        "VALIDATION_FAILED");
    problem(
        write(
            post(tasksPath(w)),
            w.owner,
            "{\"title\":\"b\",\"teamId\":\""
                + team
                + "\",\"primaryAssigneeUserId\":\""
                + manager
                + "\"}"),
        400,
        "VALIDATION_FAILED");

    // Moving a task to another team keeps only the assignees who are in it.
    UUID task =
        UUID.fromString(
            json.readTree(
                    created(
                        write(
                            post(tasksPath(w)),
                            w.owner,
                            "{\"title\":\"c\",\"primaryAssigneeUserId\":\"" + manager + "\"}")))
                .get("taskId")
                .asString());
    JsonNode moved =
        json.readTree(
            ok(write(patch(tasksPath(w) + "/" + task), w.owner, "{\"teamId\":\"" + team + "\"}")));
    assertThat(moved.get("teamId").asString()).isEqualTo(team.toString());
    assertThat(moved.get("assignees")).isEmpty();
  }

  @Test
  void onlyAStaffJoinsATeamAndLeavingResetsTheTeamOverrides() throws Exception {
    World w = world();
    UUID team = w.team("방송팀");
    UUID manager = w.operator("Manager", "MANAGER");
    UUID staff = w.operator("Staff", "STAFF");
    problem(
        write(
            post(eventPath(w) + "/invitations"),
            w.owner,
            "{\"email\":\"m@example.com\",\"role\":\"MANAGER\",\"teamId\":\"" + team + "\"}"),
        400,
        "VALIDATION_FAILED");

    w.move(staff, team);
    assertThat(overrides(w, staff))
        .containsExactlyInAnyOrder("CHECKIN_WRITE:REVOKE", "TASK_WRITE:GRANT");
    problem(write(delete(teamsPath(w) + "/" + team), w.owner, null), 409, "CONFLICT");

    // A STAFF made MANAGER leaves the team.
    ok(write(patch(eventPath(w) + "/operators/" + staff), w.owner, "{\"role\":\"MANAGER\"}"));
    assertThat(teamOf(staff, w)).isNull();

    UUID other = w.operator("Other", "STAFF");
    w.move(other, team);
    w.moveOut(other);
    assertThat(overrides(w, other)).isEmpty();
    UUID task = w.task(w.owner, "음향 점검", team);
    String invited =
        ok(
            write(
                post(eventPath(w) + "/invitations"),
                w.owner,
                "{\"email\":\"t@example.com\",\"role\":\"STAFF\",\"teamId\":\"" + team + "\"}"));
    UUID invitation = UUID.fromString(json.readTree(invited).get("id").asString());

    ok(write(delete(teamsPath(w) + "/" + team), w.owner, null));
    assertThat(jdbc.queryForObject("SELECT team_id FROM tasks WHERE id = ?", UUID.class, task))
        .isNull();
    assertThat(
            jdbc.queryForObject(
                "SELECT status FROM event_invitations WHERE id = ?", String.class, invitation))
        .isEqualTo("REVOKED");
  }

  @Test
  void aNewOperatorStartsUnassignedAndSeesAlmostNothing() throws Exception {
    World w = world();
    UUID team = w.team("방송팀");
    w.task(w.owner, "숙소 계약", null);
    UUID newcomer = w.member("새 운영자");

    JsonNode added =
        json.readTree(
            ok(
                write(
                    post(eventPath(w) + "/operators"),
                    w.owner,
                    "{\"userId\":\"" + newcomer + "\",\"role\":\"STAFF\"}")));
    assertThat(added.get("unassigned").asBoolean()).isTrue();
    assertThat(added.get("teamId").isNull()).isTrue();
    assertThat(overrides(w, newcomer)).isEmpty();
    Cookie session = login(newcomer);

    JsonNode event = read(eventPath(w), session);
    assertThat(event.get("myUnassigned").asBoolean()).isTrue();
    mvc.perform(get(eventPath(w) + "/operators/" + newcomer).cookie(session))
        .andExpect(status().isOk());
    mvc.perform(get(eventPath(w) + "/notifications").cookie(session)).andExpect(status().isOk());
    mvc.perform(get(eventPath(w) + "/updates").cookie(session)).andExpect(status().isOk());
    for (String blocked :
        List.of(
            "/tasks",
            "/notices",
            "/schedule",
            "/teams",
            "/operators",
            "/next-steps",
            "/applications",
            "/check-ins/summary",
            "/overview")) {
      problem(get(eventPath(w) + blocked).cookie(session), 403, "FORBIDDEN");
    }
    problem(write(post(tasksPath(w)), session, "{\"title\":\"x\"}"), 403, "FORBIDDEN");
    // Nobody hands them a 준비팀 task either.
    problem(
        write(
            post(tasksPath(w)),
            w.owner,
            "{\"title\":\"a\",\"primaryAssigneeUserId\":\"" + newcomer + "\"}"),
        400,
        "VALIDATION_FAILED");

    // Into the 준비팀 as a MANAGER, then back, then into a team.
    JsonNode prep = json.readTree(ok(moveTo(w, newcomer, "{\"role\":\"MANAGER\"}")));
    assertThat(prep.get("role").asString()).isEqualTo("MANAGER");
    assertThat(prep.get("unassigned").asBoolean()).isFalse();
    assertThat(titles(read(tasksPath(w), session))).containsExactly("숙소 계약");

    JsonNode back = json.readTree(ok(moveTo(w, newcomer, "{\"unassigned\":true}")));
    assertThat(back.get("role").asString()).isEqualTo("STAFF");
    assertThat(back.get("unassigned").asBoolean()).isTrue();
    problem(get(tasksPath(w)).cookie(session), 403, "FORBIDDEN");

    JsonNode placed = json.readTree(ok(moveTo(w, newcomer, "{\"teamId\":\"" + team + "\"}")));
    assertThat(placed.get("teamId").asString()).isEqualTo(team.toString());
    assertThat(placed.get("unassigned").asBoolean()).isFalse();
    assertThat(overrides(w, newcomer))
        .containsExactlyInAnyOrder("CHECKIN_WRITE:REVOKE", "TASK_WRITE:GRANT");
    assertThat(titles(read(tasksPath(w), session))).isEmpty();

    JsonNode staff = json.readTree(ok(moveTo(w, newcomer, "{\"role\":\"STAFF\"}")));
    assertThat(staff.get("teamId").isNull()).isTrue();
    assertThat(staff.get("unassigned").asBoolean()).isFalse();
    assertThat(overrides(w, newcomer)).isEmpty();

    problem(moveTo(w, w.ownerId, "{\"unassigned\":true}"), 400, "VALIDATION_FAILED");
    problem(
        moveTo(w, newcomer, "{\"teamId\":\"" + team + "\",\"unassigned\":true}"),
        400,
        "VALIDATION_FAILED");
  }

  @Test
  void theOwnerMayStillPlaceANewOperatorStraightAway() throws Exception {
    World w = world();
    UUID team = w.team("방송팀");
    UUID manager = w.member("Manager");
    UUID staff = w.member("Staff");
    UUID leader = w.member("Leader");

    JsonNode m =
        json.readTree(
            ok(
                write(
                    post(eventPath(w) + "/operators"),
                    w.owner,
                    "{\"userId\":\"" + manager + "\",\"role\":\"MANAGER\"}")));
    assertThat(m.get("unassigned").asBoolean()).isFalse();
    JsonNode s =
        json.readTree(
            ok(
                write(
                    post(eventPath(w) + "/operators"),
                    w.owner,
                    "{\"userId\":\"" + staff + "\",\"role\":\"STAFF\",\"unassigned\":false}")));
    assertThat(s.get("unassigned").asBoolean()).isFalse();
    JsonNode l =
        json.readTree(
            ok(
                write(
                    post(eventPath(w) + "/operators"),
                    w.owner,
                    "{\"userId\":\"" + leader + "\",\"teamId\":\"" + team + "\"}")));
    assertThat(l.get("role").asString()).isEqualTo("STAFF");
    assertThat(l.get("teamId").asString()).isEqualTo(team.toString());

    // An invitation starts in 미배정 too, and keeps it on accepting.
    JsonNode invited =
        json.readTree(
            ok(
                write(
                    post(eventPath(w) + "/invitations"),
                    w.owner,
                    "{\"email\":\"new@example.com\",\"role\":\"STAFF\"}")));
    UUID invitation = UUID.fromString(invited.get("id").asString());
    assertThat(
            jdbc.queryForObject(
                "SELECT unassigned FROM event_invitations WHERE id = ?", Boolean.class, invitation))
        .isTrue();
    JsonNode pending = read(eventPath(w) + "/invitations", w.owner).get("items").get(0);
    assertThat(pending.get("unassigned").asBoolean()).isTrue();
  }

  @Test
  void withoutTeamsThereIsNoUnassigned() throws Exception {
    World w = world();
    jdbc.update("DELETE FROM event_features WHERE event_id = ? AND feature = 'teams'", w.eventId);
    UUID person = w.member("Staff");
    JsonNode added =
        json.readTree(
            ok(
                write(
                    post(eventPath(w) + "/operators"),
                    w.owner,
                    "{\"userId\":\"" + person + "\",\"role\":\"STAFF\"}")));
    assertThat(added.get("unassigned").asBoolean()).isFalse();
    problem(moveTo(w, person, "{\"unassigned\":true}"), 400, "VALIDATION_FAILED");
  }

  @Test
  void aTeamReadsAndHearsOfOnlyTheNoticesSharedWithIt() throws Exception {
    World w = world();
    UUID team = w.team("방송팀");
    UUID leader = w.operator("방송팀장", "STAFF");
    UUID prep = w.operator("준비팀원", "STAFF");
    UUID newcomer = w.operator("새 운영자", "STAFF");
    w.move(leader, team);
    ok(moveTo(w, newcomer, "{\"unassigned\":true}"));

    UUID secret = notice(w, "숙소 계약 진행", "[]");
    UUID shared = notice(w, "집회 순서", "[\"" + team + "\"]");
    Cookie session = login(leader);

    JsonNode list = read(eventPath(w) + "/notices", session);
    List<String> titles = new ArrayList<>();
    list.get("items").forEach(item -> titles.add(item.get("title").asString()));
    assertThat(titles).containsExactly("집회 순서");
    assertThat(list.get("items").get(0).get("teamIds")).isEmpty();
    problem(get(eventPath(w) + "/notices/" + secret).cookie(session), 404, "RESOURCE_NOT_FOUND");
    mvc.perform(get(eventPath(w) + "/notices/" + shared).cookie(session))
        .andExpect(status().isOk());
    problem(
        write(
            post(eventPath(w) + "/notices"),
            session,
            "{\"title\":\"x\",\"body\":\"y\",\"audience\":[{\"type\":\"STAFF\"}]}"),
        403,
        "FORBIDDEN");

    // The 준비팀 sees both and which team reads the shared one.
    JsonNode mine = read(eventPath(w) + "/notices/" + shared, w.owner);
    assertThat(texts(mine.get("teamIds"))).containsExactly(team.toString());

    assertThat(noticeNotifications(leader)).containsExactly("집회 순서");
    assertThat(noticeNotifications(prep)).containsExactlyInAnyOrder("숙소 계약 진행", "집회 순서");
    assertThat(noticeNotifications(newcomer)).isEmpty();
  }

  // ------------------------------------------------------------------ helpers

  private UUID notice(World w, String title, String teamIds) throws Exception {
    String body =
        created(
            write(
                post(eventPath(w) + "/notices"),
                w.owner,
                "{\"title\":\""
                    + title
                    + "\",\"body\":\"본문\",\"audience\":[{\"type\":\"STAFF\"}],"
                    + "\"publish\":true,\"teamIds\":"
                    + teamIds
                    + "}"));
    return UUID.fromString(json.readTree(body).get("notice").get("noticeId").asString());
  }

  private List<String> noticeNotifications(UUID userId) {
    return jdbc.queryForList(
        "SELECT body FROM notifications WHERE recipient_user_id = ? AND target_type = 'NOTICE'",
        String.class,
        userId);
  }

  private MockHttpServletRequestBuilder moveTo(World w, UUID userId, String body) {
    return write(put(eventPath(w) + "/operators/" + userId + "/team"), w.owner, body);
  }

  private List<String> overrides(World w, UUID userId) {
    return jdbc.queryForList(
        "SELECT permission || ':' || effect FROM event_user_permissions"
            + " WHERE event_id = ? AND user_id = ?",
        String.class,
        w.eventId,
        userId);
  }

  private UUID teamOf(UUID userId, World w) {
    return jdbc.queryForObject(
        "SELECT team_id FROM event_users WHERE event_id = ? AND user_id = ?",
        UUID.class,
        w.eventId,
        userId);
  }

  private static List<String> titles(JsonNode page) {
    List<String> out = new ArrayList<>();
    page.get("items").forEach(item -> out.add(item.get("title").asString()));
    return out;
  }

  private static List<String> texts(JsonNode list) {
    List<String> out = new ArrayList<>();
    list.forEach(item -> out.add(item.asString()));
    return out;
  }

  private JsonNode read(String path, Cookie session) throws Exception {
    return json.readTree(ok(get(path).cookie(session)));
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

  private UUID user(String name) {
    UUID id = UUID.randomUUID();
    jdbc.update("INSERT INTO users (id, display_name) VALUES (?, ?)", id, name);
    return id;
  }

  private void member(UUID spaceId, UUID userId, String role) {
    jdbc.update(
        "INSERT INTO members (space_id, user_id, role) VALUES (?, ?, ?)", spaceId, userId, role);
  }

  private static String eventPath(World w) {
    return "/api/v1/operator/events/" + w.eventId;
  }

  private static String teamsPath(World w) {
    return eventPath(w) + "/teams";
  }

  private static String tasksPath(World w) {
    return eventPath(w) + "/tasks";
  }

  private static String schedulePath(World w) {
    return eventPath(w) + "/schedule";
  }

  /** A space with a DRAFT event its owner created, with 팀 turned on. */
  @Test
  void aTeamReadsOnlyTheScheduleItemsSharedWithIt() throws Exception {
    World w = world();
    jdbc.update(
        "UPDATE events SET start_date = DATE '2027-02-25', end_date = DATE '2027-02-27' WHERE id = ?",
        w.eventId);
    UUID team = w.team("방송팀");
    UUID other = w.team("찬양팀");
    UUID leader = w.operator("방송팀장", "STAFF");
    w.move(leader, team);
    UUID worship = w.scheduleItem("저녁 집회", "1부 찬양 20분, 말씀 40분");
    UUID hidden = w.scheduleItem("조장 모임", "조 편성 확인");
    String teams = schedulePath(w) + "/items/" + worship + "/teams";

    JsonNode shared =
        json.readTree(
            ok(write(put(teams), w.owner, "{\"teamIds\":[\"" + team + "\",\"" + other + "\"]}")));
    assertThat(shared.get("teamIds")).hasSize(2);
    problem(
        write(put(teams), w.owner, "{\"teamIds\":[\"" + UUID.randomUUID() + "\"]}"),
        400,
        "VALIDATION_FAILED");

    // The 준비팀 sees every item with its teams.
    JsonNode board = read(schedulePath(w), w.owner);
    assertThat(board.get("items")).hasSize(2);
    assertThat(board.get("items").get(0).get("teamIds")).hasSize(2);

    // The team sees the shared item's title, time and place, nothing else of the schedule.
    Cookie session = login(leader);
    JsonNode seen = read(schedulePath(w), session);
    assertThat(seen.get("items")).hasSize(1);
    JsonNode item = seen.get("items").get(0);
    assertThat(item.get("title").asString()).isEqualTo("저녁 집회");
    assertThat(item.get("startTime").asString()).isEqualTo("19:30");
    assertThat(item.get("place").asString()).isEqualTo("대강당");
    assertThat(item.get("description").isNull()).isTrue();
    assertThat(item.get("teamIds")).hasSize(1);
    assertThat(seen.get("publication").get("hasUnpublishedChanges").asBoolean()).isFalse();
    assertThat(seen.get("slots")).isEmpty();
    problem(write(put(teams), session, "{\"teamIds\":[]}"), 403, "FORBIDDEN");
    problem(get(schedulePath(w) + "/published").cookie(session), 403, "FORBIDDEN");

    // 큐시트 (DEC-177): the team reads the shared item's, never another item's, and writes none.
    String cues = schedulePath(w) + "/items/" + worship + "/cues";
    String sheet =
        "{\"expectedVersion\":0,\"cues\":[{\"cueId\":\""
            + UUID.randomUUID()
            + "\",\"title\":\"찬양\",\"minutes\":20}]}";
    problem(write(put(cues), session, sheet), 403, "FORBIDDEN");
    ok(write(put(cues), w.owner, sheet));
    assertThat(read(cues, session).get("cues")).hasSize(1);
    assertThat(read(schedulePath(w), session).get("items").get(0).get("cueCount").asInt())
        .isEqualTo(1);
    problem(
        write(post(cues + "/current"), session, "{\"from\":null,\"to\":null}"), 403, "FORBIDDEN");
    problem(
        get(schedulePath(w) + "/items/" + hidden + "/cues").cookie(session),
        404,
        "RESOURCE_NOT_FOUND");

    // 집회장 큰 화면 (DEC-186): the same items, and the design to read only.
    String hall = "/hall-screen";
    assertThat(read(schedulePath(w) + "/items/" + worship + hall, session).get("title").asString())
        .isEqualTo("저녁 집회");
    problem(
        get(schedulePath(w) + "/items/" + hidden + hall).cookie(session),
        404,
        "RESOURCE_NOT_FOUND");
    String design = schedulePath(w).replace("/schedule", "/designs/hall-screen");
    assertThat(read(design, session).get("version").asInt()).isZero();
    problem(write(put(design), session, "{}"), 403, "FORBIDDEN");

    // 선택 특강 (DEC-189) is the 준비팀's, on a shared item too.
    problem(
        get(schedulePath(w) + "/items/" + worship + "/choices").cookie(session), 403, "FORBIDDEN");

    // Taking the team off hides the item again.
    ok(write(put(teams), w.owner, "{\"teamIds\":[\"" + other + "\"]}"));
    problem(get(cues).cookie(session), 404, "RESOURCE_NOT_FOUND");
    assertThat(read(schedulePath(w), session).get("items")).isEmpty();
  }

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
    jdbc.update(
        "INSERT INTO event_features (space_id, event_id, feature, enabled_at)"
            + " VALUES (?, ?, 'teams', now()) ON CONFLICT DO NOTHING",
        spaceId,
        eventId);
    return new World(spaceId, eventId, owner, ownerId);
  }

  private final class World {
    final UUID spaceId;
    final UUID eventId;
    final Cookie owner;
    final UUID ownerId;

    World(UUID spaceId, UUID eventId, Cookie owner, UUID ownerId) {
      this.spaceId = spaceId;
      this.eventId = eventId;
      this.owner = owner;
      this.ownerId = ownerId;
    }

    UUID operator(String name, String role) {
      UUID id = user(name);
      TeamHttpIT.this.member(spaceId, id, "MEMBER");
      jdbc.update(
          "INSERT INTO event_users (space_id, event_id, user_id, role) VALUES (?, ?, ?, ?)",
          spaceId,
          eventId,
          id,
          role);
      return id;
    }

    /** A space member who is not on the event yet. */
    UUID member(String name) {
      UUID id = user(name);
      TeamHttpIT.this.member(spaceId, id, "MEMBER");
      return id;
    }

    UUID team(String name) throws Exception {
      String body = created(write(post(teamsPath(this)), owner, "{\"name\":\"" + name + "\"}"));
      return UUID.fromString(json.readTree(body).get("teamId").asString());
    }

    UUID scheduleItem(String title, String description) throws Exception {
      String body =
          created(
              write(
                  post(schedulePath(this) + "/items"),
                  owner,
                  "{\"day\":1,\"startTime\":\"19:30\",\"title\":\""
                      + title
                      + "\",\"place\":\"대강당\",\"description\":\""
                      + description
                      + "\",\"category\":\"WORSHIP\",\"audience\":[{\"type\":\"ALL\"}]}"));
      return UUID.fromString(json.readTree(body).get("item").get("itemId").asString());
    }

    void move(UUID userId, UUID teamId) throws Exception {
      ok(
          write(
              put(eventPath(this) + "/operators/" + userId + "/team"),
              owner,
              "{\"teamId\":\"" + teamId + "\"}"));
    }

    void moveOut(UUID userId) throws Exception {
      ok(
          write(
              put(eventPath(this) + "/operators/" + userId + "/team"), owner, "{\"teamId\":null}"));
    }

    UUID task(Cookie session, String title, UUID teamId) throws Exception {
      String team = teamId == null ? "" : ",\"teamId\":\"" + teamId + "\"";
      String body =
          created(
              write(post(tasksPath(this)), session, "{\"title\":\"" + title + "\"" + team + "}"));
      return UUID.fromString(json.readTree(body).get("taskId").asString());
    }
  }
}
