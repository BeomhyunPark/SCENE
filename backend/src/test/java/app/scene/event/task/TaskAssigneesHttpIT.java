package app.scene.event.task;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.common.audit.AuditActions;
import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.web.RequestIdFilter;
import app.scene.event.retrospective.draft.DraftCounts;
import app.scene.event.retrospective.draft.mapper.RetroDraftQueryMapper;
import app.scene.space.MembershipLeaveService;
import app.scene.support.PostgresTestcontainer;
import jakarta.servlet.http.Cookie;
import java.time.LocalDate;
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
 * #834: one primary assignee (주 담당자) and secondaries (부담당자) on a task, and the "나를 … 담당자로 지정했어요"
 * operator notification. The single-assignee rules of DEC-062 carry over: a change bumps the
 * version once, removal and leave take one person off, and any assignee may check and complete.
 */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class TaskAssigneesHttpIT {

  private static final String OPERATOR_COOKIE = "SCENE_SESSION";
  private static final String CSRF_COOKIE = "XSRF-TOKEN";
  private static final String CSRF_HEADER = "X-XSRF-TOKEN";
  private static final String CSRF = "csrf-token";

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;
  @Autowired MembershipLeaveService leave;
  @Autowired RetroDraftQueryMapper retroDraft;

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
  void createListAndDetailShowThePrimaryFirstThenSecondariesByName() throws Exception {
    Fixture fx = seed();
    Cookie owner = login(fx.ownerId);

    JsonNode created =
        json.readTree(
            send(
                post(tasks(fx.eventId)),
                owner,
                "{\"title\":\"안내 데스크\",\"primaryAssigneeUserId\":\""
                    + fx.staffId
                    + "\",\"secondaryAssigneeUserIds\":[\""
                    + fx.managerId
                    + "\",\""
                    + fx.staffId
                    + "\",\""
                    + fx.managerId
                    + "\"]}",
                201));
    UUID taskId = UUID.fromString(created.get("taskId").asString());
    assertThat(created.get("version").asInt()).isZero();
    assertThat(names(created.get("assignees"))).containsExactly("Event Staff*", "Event Manager");
    assertThat(created.get("assignees").get(0).propertyNames())
        .containsExactly("userId", "displayName", "primary");
    assertThat(primaryOf(taskId)).isEqualTo(fx.staffId);
    assertThat(assignees(taskId)).containsExactlyInAnyOrder(fx.managerId, fx.staffId);

    JsonNode list = json.readTree(read(owner, tasks(fx.eventId)));
    assertThat(names(list.get("items").get(0).get("assignees")))
        .containsExactly("Event Staff*", "Event Manager");
    assertThat(list.get("items").get(0).has("assigneeUserId")).isFalse();

    JsonNode detail = json.readTree(read(owner, taskPath(fx.eventId, taskId)));
    assertThat(names(detail.get("assignees"))).containsExactly("Event Staff*", "Event Manager");

    JsonNode none = json.readTree(send(post(tasks(fx.eventId)), owner, "{\"title\":\"혼자\"}", 201));
    assertThat(none.get("assignees").isArray()).isTrue();
    assertThat(none.get("assignees").isEmpty()).isTrue();
  }

  @Test
  void patchChangesRolesAndBumpsTheVersionOnlyWhenSomethingChanges() throws Exception {
    Fixture fx = seed();
    Cookie owner = login(fx.ownerId);
    UUID taskId = task(fx, "TODO", fx.managerId);

    JsonNode both =
        patchAssignees(
            owner, fx, taskId, "{\"secondaryAssigneeUserIds\":[\"" + fx.staffId + "\"]}");
    assertThat(both.get("version").asInt()).isEqualTo(1);
    assertThat(names(both.get("assignees"))).containsExactly("Event Manager*", "Event Staff");

    JsonNode same =
        patchAssignees(
            owner,
            fx,
            taskId,
            "{\"primaryAssigneeUserId\":\""
                + fx.managerId
                + "\",\"secondaryAssigneeUserIds\":[\""
                + fx.staffId
                + "\"]}");
    assertThat(same.get("version").asInt()).as("nothing changed").isEqualTo(1);

    // Promoting a secondary drops them from the secondaries.
    JsonNode promoted =
        patchAssignees(owner, fx, taskId, "{\"primaryAssigneeUserId\":\"" + fx.staffId + "\"}");
    assertThat(promoted.get("version").asInt()).isEqualTo(2);
    assertThat(names(promoted.get("assignees"))).containsExactly("Event Staff*");

    JsonNode withSecondary =
        patchAssignees(
            owner, fx, taskId, "{\"secondaryAssigneeUserIds\":[\"" + fx.managerId + "\"]}");
    assertThat(names(withSecondary.get("assignees")))
        .containsExactly("Event Staff*", "Event Manager");

    // Clearing the primary clears the secondaries too.
    JsonNode cleared = patchAssignees(owner, fx, taskId, "{\"primaryAssigneeUserId\":null}");
    assertThat(cleared.get("assignees").isEmpty()).isTrue();
    assertThat(cleared.get("version").asInt()).isEqualTo(4);
    assertThat(assignees(taskId)).isEmpty();
    assertThat(auditCount(fx.eventId, AuditActions.TASK_ASSIGNEE_CLEARED)).isZero();
  }

  @Test
  void badAssigneesAreRejectedOnTheirField() throws Exception {
    Fixture fx = seed();
    Cookie owner = login(fx.ownerId);
    UUID taskId = task(fx, "TODO", fx.managerId);
    UUID outsider = user("Outsider");

    record Case(String body, String field) {}
    List<Case> cases = new ArrayList<>();
    cases.add(
        new Case(
            "{\"secondaryAssigneeUserIds\":\"" + fx.staffId + "\"}", "secondaryAssigneeUserIds"));
    cases.add(
        new Case(
            "{\"secondaryAssigneeUserIds\":[\"" + fx.staffId + "\",\"" + outsider + "\"]}",
            "secondaryAssigneeUserIds"));
    cases.add(new Case("{\"secondaryAssigneeUserIds\":[1]}", "secondaryAssigneeUserIds"));
    cases.add(
        new Case("{\"primaryAssigneeUserId\":\"" + outsider + "\"}", "primaryAssigneeUserId"));
    cases.add(
        new Case("{\"primaryAssigneeUserId\":[\"" + fx.staffId + "\"]}", "primaryAssigneeUserId"));
    cases.add(new Case("{\"assigneeUserId\":\"" + fx.staffId + "\"}", "primaryAssigneeUserId"));
    cases.add(
        new Case(
            "{\"primaryAssigneeUserId\":null,\"secondaryAssigneeUserIds\":[\""
                + fx.staffId
                + "\"]}",
            "secondaryAssigneeUserIds"));
    StringBuilder many = new StringBuilder("{\"secondaryAssigneeUserIds\":[");
    for (int i = 0; i < 21; i++) {
      many.append(i == 0 ? "" : ",").append('"').append(UUID.randomUUID()).append('"');
    }
    cases.add(new Case(many.append("]}").toString(), "secondaryAssigneeUserIds"));
    for (Case one : cases) {
      mvc.perform(write(patch(taskPath(fx.eventId, taskId)), owner, one.body()))
          .andExpect(status().isBadRequest())
          .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"))
          .andExpect(jsonPath("$.errors[0].field").value(one.field()));
    }
    // A secondary without a primary on create.
    mvc.perform(
            write(
                post(tasks(fx.eventId)),
                owner,
                "{\"title\":\"x\",\"secondaryAssigneeUserIds\":[\"" + fx.staffId + "\"]}"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors[0].field").value("secondaryAssigneeUserIds"));
    assertThat(assignees(taskId)).containsExactly(fx.managerId);
    assertThat(taskVersion(taskId)).isZero();
  }

  @Test
  void aSecondaryMayCheckAndComplete() throws Exception {
    Fixture fx = seed();
    UUID taskId = task(fx, "TODO", fx.managerId);
    secondary(fx, taskId, fx.staffId);
    UUID itemId = item(fx, taskId);
    Cookie staff = login(fx.staffId);

    JsonNode detail = json.readTree(read(staff, taskPath(fx.eventId, taskId)));
    assertThat(detail.get("actions").get("canCheck").asBoolean()).isTrue();

    send(put(taskPath(fx.eventId, taskId) + "/items/" + itemId), staff, "{\"checked\":true}", 200);
    JsonNode done =
        json.readTree(
            send(
                post(taskPath(fx.eventId, taskId) + "/complete"),
                staff,
                "{\"version\":" + taskVersion(taskId) + "}",
                200));
    assertThat(done.get("status").asString()).isEqualTo("DONE");
    assertThat(names(done.get("assignees"))).containsExactly("Event Manager*", "Event Staff");
  }

  @Test
  void newAssigneesOtherThanTheActorAreToldTheirRole() throws Exception {
    Fixture fx = seed();
    Cookie owner = login(fx.ownerId);

    JsonNode created =
        json.readTree(
            send(
                post(tasks(fx.eventId)),
                owner,
                "{\"title\":\"명찰 인쇄\",\"primaryAssigneeUserId\":\""
                    + fx.managerId
                    + "\",\"secondaryAssigneeUserIds\":[\""
                    + fx.ownerId
                    + "\"]}",
                201));
    UUID taskId = UUID.fromString(created.get("taskId").asString());

    JsonNode mine = notifications(login(fx.managerId), fx.eventId);
    assertThat(mine.get("unreadCount").asInt()).isEqualTo(1);
    JsonNode row = mine.get("items").get(0);
    assertThat(row.get("kind").asString()).isEqualTo("TASK_ASSIGNED");
    assertThat(row.get("target").get("type").asString()).isEqualTo("TASK");
    assertThat(row.get("target").get("id").asString()).isEqualTo(taskId.toString());
    assertThat(row.get("title").asString()).isEqualTo("Event Owner님이 나를 주 담당자로 지정했어요");
    assertThat(row.get("body").asString()).isEqualTo("명찰 인쇄");
    assertThat(row.get("important").asBoolean()).isFalse();
    assertThat(notificationCount(fx.eventId, fx.ownerId)).as("the actor").isZero();

    // A new secondary is told as such; the primary, already assigned, gets nothing new.
    patchAssignees(
        owner,
        fx,
        taskId,
        "{\"secondaryAssigneeUserIds\":[\"" + fx.ownerId + "\",\"" + fx.staffId + "\"]}");
    assertThat(titles(fx.eventId, fx.staffId)).containsExactly("Event Owner님이 나를 부담당자로 지정했어요");
    assertThat(notificationCount(fx.eventId, fx.managerId)).isEqualTo(1);

    // A title change alone is no assignment.
    send(patch(taskPath(fx.eventId, taskId)), owner, "{\"title\":\"명찰 인쇄·배부\"}", 200);
    assertThat(notificationCount(fx.eventId, fx.staffId)).isEqualTo(1);

    // Moving a secondary up to primary tells them (the unread row merges, count 2).
    patchAssignees(
        login(fx.managerId),
        fx,
        taskId,
        "{\"primaryAssigneeUserId\":\""
            + fx.staffId
            + "\",\"secondaryAssigneeUserIds\":[\""
            + fx.managerId
            + "\"]}");
    assertThat(titles(fx.eventId, fx.staffId)).containsExactly("Event Manager님이 나를 주 담당자로 지정했어요");
    // The primary moved down to secondary is not told.
    assertThat(notificationCount(fx.eventId, fx.managerId)).isEqualTo(1);

    // Assigning yourself makes nothing.
    grantTaskWrite(fx, fx.staffId);
    UUID own = task(fx, "TODO", null);
    patchAssignees(
        login(fx.staffId), fx, own, "{\"primaryAssigneeUserId\":\"" + fx.staffId + "\"}");
    assertThat(notificationCount(fx.eventId, fx.staffId)).isEqualTo(1);
  }

  @Test
  void removingThePrimaryEmptiesTheirSlotAndKeepsTheSecondaries() throws Exception {
    Fixture fx = seed();
    Cookie owner = login(fx.ownerId);
    UUID shared = task(fx, "DONE", fx.managerId);
    secondary(fx, shared, fx.staffId);
    UUID solo = task(fx, "TODO", fx.managerId);
    UUID other = task(fx, "TODO", fx.staffId);

    mvc.perform(
            delete("/api/v1/operator/events/" + fx.eventId + "/operators/" + fx.managerId)
                .cookie(owner, csrf())
                .header(CSRF_HEADER, CSRF))
        .andExpect(status().isOk());

    assertThat(assignees(shared)).containsExactly(fx.staffId);
    assertThat(primaryOf(shared)).as("the slot stays empty").isNull();
    assertThat(assignees(solo)).isEmpty();
    assertThat(assignees(other)).containsExactly(fx.staffId);
    assertThat(taskVersion(shared)).isEqualTo(1);
    assertThat(taskVersion(solo)).isEqualTo(1);
    assertThat(taskVersion(other)).isZero();
    List<String> details = auditDetails(fx.eventId, AuditActions.TASK_ASSIGNEE_CLEARED);
    assertThat(details).hasSize(2);
    assertThat(String.join("", details))
        .contains(shared.toString(), solo.toString(), fx.managerId.toString(), "운영자 제거")
        .contains("\"primary\": true")
        .doesNotContain(other.toString());

    // The list still shows the secondary; a title change leaves them as they are.
    JsonNode detail =
        json.readTree(send(patch(taskPath(fx.eventId, shared)), owner, "{\"title\":\"정리\"}", 200));
    assertThat(names(detail.get("assignees"))).containsExactly("Event Staff");
  }

  @Test
  void anOpenSharedTaskBlocksLeaveAndRetroCountsItOnce() throws Exception {
    Fixture fx = seed();
    UUID shared = task(fx, "DOING", fx.ownerId);
    secondary(fx, shared, fx.staffId);
    secondary(fx, shared, fx.managerId);

    // DEC-124: the preview leaves room to keep the event; stopping it is blocked.
    assertThat(leave.leavePreview(fx.spaceId, fx.staffId)).isNull();
    assertThatThrownBy(() -> leave.leave(fx.spaceId, fx.staffId, List.of()))
        .isInstanceOfSatisfying(
            SceneException.class, e -> assertThat(e.code()).isEqualTo(ErrorCode.RESPONSIBILITY));

    DraftCounts counts =
        retroDraft.counts(fx.spaceId, fx.eventId, LocalDate.of(2026, 12, 8), "Asia/Seoul");
    assertThat(counts.tasksTotal()).isEqualTo(1);
    assertThat(counts.tasksDoing()).isEqualTo(1);
  }

  private JsonNode patchAssignees(Cookie session, Fixture fx, UUID taskId, String body)
      throws Exception {
    return json.readTree(send(patch(taskPath(fx.eventId, taskId)), session, body, 200));
  }

  private List<String> titles(UUID eventId, UUID userId) {
    return jdbc.queryForList(
        "SELECT title FROM notifications WHERE event_id = ? AND recipient_user_id = ?"
            + " AND kind = 'TASK_ASSIGNED' ORDER BY seq",
        String.class,
        eventId,
        userId);
  }

  private UUID primaryOf(UUID taskId) {
    List<UUID> rows =
        jdbc.queryForList(
            "SELECT user_id FROM task_assignees WHERE task_id = ? AND is_primary",
            UUID.class,
            taskId);
    return rows.isEmpty() ? null : rows.getFirst();
  }

  private void secondary(Fixture fx, UUID taskId, UUID userId) {
    jdbc.update(
        "INSERT INTO task_assignees (space_id, event_id, task_id, user_id) VALUES (?, ?, ?, ?)",
        fx.spaceId,
        fx.eventId,
        taskId,
        userId);
  }

  private JsonNode notifications(Cookie session, UUID eventId) throws Exception {
    return json.readTree(read(session, "/api/v1/operator/events/" + eventId + "/notifications"));
  }

  private int notificationCount(UUID eventId, UUID userId) {
    return jdbc.queryForObject(
        "SELECT count(*) FROM notifications WHERE event_id = ? AND recipient_user_id = ?"
            + " AND kind = 'TASK_ASSIGNED'",
        Integer.class,
        eventId,
        userId);
  }

  private static List<String> names(JsonNode assignees) {
    List<String> out = new ArrayList<>();
    for (JsonNode one : assignees) {
      out.add(one.get("displayName").asString() + (one.get("primary").asBoolean() ? "*" : ""));
    }
    return out;
  }

  private String read(Cookie session, String path) throws Exception {
    return mvc.perform(get(path).cookie(session))
        .andExpect(status().isOk())
        .andReturn()
        .getResponse()
        .getContentAsString();
  }

  private String send(MockHttpServletRequestBuilder request, Cookie session, String body, int code)
      throws Exception {
    return mvc.perform(write(request, session, body))
        .andExpect(status().is(code))
        .andReturn()
        .getResponse()
        .getContentAsString();
  }

  private static MockHttpServletRequestBuilder write(
      MockHttpServletRequestBuilder request, Cookie session, String body) {
    return request
        .cookie(session, csrf())
        .header(CSRF_HEADER, CSRF)
        .contentType(MediaType.APPLICATION_JSON)
        .content(body);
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

  private static String tasks(UUID eventId) {
    return "/api/v1/operator/events/" + eventId + "/tasks";
  }

  private static String taskPath(UUID eventId, UUID taskId) {
    return tasks(eventId) + "/" + taskId;
  }

  private Fixture seed() {
    Fixture fx =
        new Fixture(
            UUID.randomUUID(),
            UUID.randomUUID(),
            UUID.randomUUID(),
            UUID.randomUUID(),
            UUID.randomUUID());
    user(fx.ownerId, "Event Owner");
    user(fx.managerId, "Event Manager");
    user(fx.staffId, "Event Staff");
    jdbc.update("INSERT INTO spaces (id, name) VALUES (?, 'space')", fx.spaceId);
    member(fx.spaceId, fx.ownerId, "OWNER");
    member(fx.spaceId, fx.managerId, "MEMBER");
    member(fx.spaceId, fx.staffId, "MEMBER");
    jdbc.update(
        """
        INSERT INTO events (id, space_id, name, lifecycle_status, lifecycle_version)
        VALUES (?, ?, 'event', 'ACTIVE', 0)
        """,
        fx.eventId,
        fx.spaceId);
    operator(fx, fx.ownerId, "OWNER");
    operator(fx, fx.managerId, "MANAGER");
    operator(fx, fx.staffId, "STAFF");
    return fx;
  }

  private void user(UUID id, String name) {
    jdbc.update("INSERT INTO users (id, display_name) VALUES (?, ?)", id, name);
  }

  private UUID user(String name) {
    UUID id = UUID.randomUUID();
    user(id, name);
    return id;
  }

  private void member(UUID spaceId, UUID userId, String role) {
    jdbc.update(
        "INSERT INTO members (space_id, user_id, role) VALUES (?, ?, ?)", spaceId, userId, role);
  }

  private void operator(Fixture fx, UUID userId, String role) {
    jdbc.update(
        "INSERT INTO event_users (space_id, event_id, user_id, role) VALUES (?, ?, ?, ?)",
        fx.spaceId,
        fx.eventId,
        userId,
        role);
  }

  private void grantTaskWrite(Fixture fx, UUID userId) {
    jdbc.update(
        """
        INSERT INTO event_user_permissions
          (space_id, event_id, user_id, permission, effect, granted_by, granted_at)
        VALUES (?, ?, ?, 'TASK_WRITE', 'GRANT', ?, now())
        """,
        fx.spaceId,
        fx.eventId,
        userId,
        fx.ownerId);
  }

  private UUID task(Fixture fx, String status, UUID assignee) {
    UUID taskId = UUID.randomUUID();
    jdbc.update(
        "INSERT INTO tasks (id, space_id, event_id, title, status) VALUES (?, ?, ?, 'task', ?)",
        taskId,
        fx.spaceId,
        fx.eventId,
        status);
    if (assignee != null) {
      jdbc.update(
          "INSERT INTO task_assignees (space_id, event_id, task_id, user_id, is_primary)"
              + " VALUES (?, ?, ?, ?, true)",
          fx.spaceId,
          fx.eventId,
          taskId,
          assignee);
    }
    return taskId;
  }

  private UUID item(Fixture fx, UUID taskId) {
    UUID itemId = UUID.randomUUID();
    jdbc.update(
        """
        INSERT INTO task_checklist_items (id, space_id, event_id, task_id, label, position)
        VALUES (?, ?, ?, ?, '확인', 0)
        """,
        itemId,
        fx.spaceId,
        fx.eventId,
        taskId);
    return itemId;
  }

  private List<UUID> assignees(UUID taskId) {
    return jdbc.queryForList(
        "SELECT user_id FROM task_assignees WHERE task_id = ? ORDER BY user_id",
        UUID.class,
        taskId);
  }

  private int taskVersion(UUID taskId) {
    return jdbc.queryForObject("SELECT version FROM tasks WHERE id = ?", Integer.class, taskId);
  }

  private int auditCount(UUID eventId, String action) {
    return jdbc.queryForObject(
        "SELECT count(*) FROM audit_logs WHERE event_id = ? AND action = ?",
        Integer.class,
        eventId,
        action);
  }

  private List<String> auditDetails(UUID eventId, String action) {
    return jdbc.queryForList(
        "SELECT detail::text FROM audit_logs WHERE event_id = ? AND action = ?",
        String.class,
        eventId,
        action);
  }

  private record Fixture(UUID spaceId, UUID eventId, UUID ownerId, UUID managerId, UUID staffId) {}
}
