package app.scene.event.group.separation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.common.web.RequestIdFilter;
import app.scene.support.PostgresTestcontainer;
import jakarta.servlet.http.Cookie;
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
 * 같은 조 피하기 (DEC-124, api.md "같은 조 피하기"): who may see and change pairs, that nobody else gets a
 * trace of them, that manual moves ignore them, that auto assignment keeps them apart, and that a
 * withdraw drops them.
 */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class GroupSeparationHttpIT {

  private static final String CSRF_HEADER = "X-XSRF-TOKEN";
  private static final String CSRF = "csrf-token";
  private static final String KEY = "GROUP_SEPARATION_MANAGE";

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
  void ownerAddsListsAndDeletesPairsWithoutAuditOrHistory() throws Exception {
    World w = world();
    UUID a = w.participant("가가");
    UUID b = w.participant("나나");
    UUID c = w.participant("다다");
    int audits = count("SELECT count(*) FROM audit_logs WHERE event_id = ?", w.eventId);

    JsonNode added = json.readTree(expect(write(post(path(w)), w.owner, pair(b, a)), 201));
    assertThat(added.get("together").asBoolean()).isFalse();
    assertThat(added.get("people")).hasSize(2);
    assertThat(added.toString()).contains("가가", "나나").doesNotContain("reason", "memo");
    String id = added.get("separationId").asString();

    // The same two people the other way round, the same person twice, someone unknown.
    problem(write(post(path(w)), w.owner, pair(a, b)), 409, "CONFLICT");
    problem(write(post(path(w)), w.owner, pair(a, a)), 400, "VALIDATION_FAILED");
    problem(
        write(post(path(w)), w.owner, "{\"participantIds\":[\"x\"]}"), 400, "VALIDATION_FAILED");
    problem(write(post(path(w)), w.owner, pair(a, UUID.randomUUID())), 404, "RESOURCE_NOT_FOUND");

    // A manual move puts the pair in one group without any check; the list then says so.
    String group = appoint(w, c).get(0);
    expect(
        write(
            post("/api/v1/operator/events/" + w.eventId + "/group-assignments"),
            w.owner,
            "{\"changes\":[" + move(a, group) + "," + move(b, group) + "]}"),
        200);
    JsonNode list = json.readTree(expect(get(path(w)).cookie(w.owner), 200));
    assertThat(list.get("items")).hasSize(1);
    assertThat(list.get("items").get(0).get("together").asBoolean()).isTrue();

    expect(write(delete(path(w) + "/" + id), w.owner, null), 204);
    problem(write(delete(path(w) + "/" + id), w.owner, null), 404, "RESOURCE_NOT_FOUND");
    assertThat(json.readTree(expect(get(path(w)).cookie(w.owner), 200)).get("items")).isEmpty();
    assertThat(count("SELECT count(*) FROM audit_logs WHERE event_id = ?", w.eventId))
        .isEqualTo(audits);

    lifecycle(w, "ENDED");
    problem(write(post(path(w)), w.owner, pair(a, b)), 409, "EVENT_ENDED");
  }

  @Test
  void aManagerWithoutTheGrantSeesNoTraceAndAGrantedOneManages() throws Exception {
    World w = world();
    UUID a = w.participant("가가");
    UUID b = w.participant("나나");
    UUID leader = w.participant("다다");
    expect(write(post(path(w)), w.owner, pair(a, b)), 201);
    appoint(w, leader, w.participant("라라"));
    UUID managerId = w.operator("Manager", "MANAGER");
    Cookie manager = login(managerId);

    problem(get(path(w)).cookie(manager), 403, "FORBIDDEN");
    problem(write(post(path(w)), manager, pair(a, leader)), 403, "FORBIDDEN");
    problem(write(delete(path(w) + "/" + UUID.randomUUID()), manager, null), 403, "FORBIDDEN");
    String board =
        expect(get("/api/v1/operator/events/" + w.eventId + "/group-board").cookie(manager), 200);
    assertThat(board).doesNotContainIgnoringCase("separation").doesNotContain("apart");
    String permissions =
        expect(
            get("/api/v1/operator/events/" + w.eventId + "/operators/" + managerId + "/permissions")
                .cookie(manager),
            200);
    assertThat(json.readTree(permissions).get("effective").toString()).doesNotContain(KEY);

    // Auto assignment by the manager keeps the pair apart and says nothing about it.
    String result = autoAssign(w, manager);
    assertThat(result).doesNotContain("apart");
    UUID groupA = groupOf(a);
    assertThat(groupA).isNotNull().isNotEqualTo(groupOf(b));

    grant(w, managerId);
    JsonNode list = json.readTree(expect(get(path(w)).cookie(manager), 200));
    assertThat(list.get("items")).hasSize(1);
    assertThat(list.get("items").get(0).get("together").asBoolean()).isFalse();
  }

  @Test
  void autoAssignmentKeepsPairsApartAndTellsOnlyTheHolder() throws Exception {
    World w = world();
    List<UUID> leaders = new ArrayList<>();
    for (int i = 0; i < 3; i++) {
      leaders.add(w.participant("조장" + i));
    }
    List<UUID> people = new ArrayList<>();
    for (int i = 0; i < 9; i++) {
      people.add(w.participant("사람" + i));
    }
    List<String> groups = appoint(w, leaders.toArray(UUID[]::new));
    // A pair of two unassigned people, and one unassigned person paired with each leader but
    // the last: the only group left for them is the last one.
    expect(write(post(path(w)), w.owner, pair(people.get(0), people.get(1))), 201);
    expect(write(post(path(w)), w.owner, pair(people.get(2), leaders.get(0))), 201);
    expect(write(post(path(w)), w.owner, pair(people.get(2), leaders.get(1))), 201);
    // Paired with every leader: no group is open to them, so they stay unassigned (DEC-124 §2-1).
    for (UUID leader : leaders) {
      expect(write(post(path(w)), w.owner, pair(people.get(3), leader)), 201);
    }

    JsonNode result = json.readTree(autoAssign(w, w.owner));
    assertThat(result.get("placed").asInt()).isEqualTo(8);
    assertThat(result.get("apartTogether").asInt()).isZero();
    assertThat(result.get("apartLeft").asInt()).isEqualTo(1);
    assertThat(groupOf(people.get(3))).isNull();
    assertThat(groupOf(people.get(0))).isNotEqualTo(groupOf(people.get(1)));
    assertThat(groupOf(people.get(2)).toString()).isEqualTo(groups.get(2));
  }

  /**
   * DEC-124 §2-1: a holder of the key cannot make a pair leader and deputy of one group; anyone
   * else saves exactly as without pairs.
   */
  @Test
  void onlyAHolderIsStoppedFromMakingAPairLeadOneGroup() throws Exception {
    World w = world();
    UUID leader = w.participant("가가");
    UUID member = w.participant("나나");
    String group = appoint(w, leader).get(0);
    expect(
        write(
            post("/api/v1/operator/events/" + w.eventId + "/group-assignments"),
            w.owner,
            "{\"changes\":[" + move(member, group) + "]}"),
        200);
    expect(write(post(path(w)), w.owner, pair(leader, member)), 201);

    String body =
        mvc.perform(leaders(w, group, leader, member, w.owner))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"))
            .andExpect(jsonPath("$.reason").value("NOT_ALLOWED_TOGETHER"))
            .andReturn()
            .getResponse()
            .getContentAsString();
    assertThat(body).doesNotContain("가가", "나나");
    assertThat(deputy(member)).isFalse();

    // A MANAGER without the key: saved, and the answer has the shape it has without pairs.
    Cookie manager = login(w.operator("Manager", "MANAGER"));
    String saved = expect(leaders(w, group, leader, member, manager), 200);
    assertThat(saved).doesNotContain("NOT_ALLOWED", "apart", "separation");
    assertThat(json.readTree(saved).get("deputyIds").get(0).asString())
        .isEqualTo(member.toString());
    assertThat(deputy(member)).isTrue();

    // The holder's list shows them together.
    JsonNode list = json.readTree(expect(get(path(w)).cookie(w.owner), 200));
    assertThat(list.get("items").get(0).get("together").asBoolean()).isTrue();
  }

  private MockHttpServletRequestBuilder leaders(
      World w, String group, UUID leader, UUID deputy, Cookie session) {
    int version =
        jdbc.queryForObject("SELECT version FROM groups WHERE id = ?::uuid", Integer.class, group);
    return write(
        put("/api/v1/operator/events/" + w.eventId + "/groups/" + group + "/leaders"),
        session,
        "{\"participantIds\":[\""
            + leader
            + "\"],\"deputyIds\":[\""
            + deputy
            + "\"],\"expectedVersion\":"
            + version
            + "}");
  }

  private boolean deputy(UUID participantId) {
    return count(
            "SELECT count(*) FROM group_assignments WHERE participant_id = ? AND deputy",
            participantId)
        > 0;
  }

  @Test
  void aWithdrawDropsThePersonsPairs() throws Exception {
    World w = world();
    UUID a = w.participant("가가");
    UUID b = w.participant("나나");
    expect(write(post(path(w)), w.owner, pair(a, b)), 201);
    expect(
        write(
            post(
                "/api/v1/operator/events/"
                    + w.eventId
                    + "/applications/"
                    + w.applications.get(w.participants.indexOf(a))
                    + "/withdraw"),
            w.owner,
            "{}"),
        200);
    assertThat(count("SELECT count(*) FROM group_separations WHERE event_id = ?", w.eventId))
        .isZero();
  }

  // --- helpers

  private String autoAssign(World w, Cookie session) throws Exception {
    long version =
        json.readTree(
                expect(
                    get("/api/v1/operator/events/" + w.eventId + "/group-board").cookie(session),
                    200))
            .get("boardVersion")
            .asLong();
    return expect(
        write(
            post("/api/v1/operator/events/" + w.eventId + "/groups/auto-assign"),
            session,
            "{\"expectedBoardVersion\":" + version + "}"),
        200);
  }

  /** 조장 정하기 (DEC-112): one group per leader, in order. Returns the group ids. */
  private List<String> appoint(World w, UUID... leaders) throws Exception {
    long version =
        json.readTree(
                expect(
                    get("/api/v1/operator/events/" + w.eventId + "/group-board").cookie(w.owner),
                    200))
            .get("boardVersion")
            .asLong();
    List<String> ids = new ArrayList<>();
    for (UUID leader : leaders) {
      ids.add("\"" + leader + "\"");
    }
    expect(
        write(
            post("/api/v1/operator/events/" + w.eventId + "/groups/leaders"),
            w.owner,
            "{\"participantIds\":["
                + String.join(",", ids)
                + "],\"expectedBoardVersion\":"
                + version
                + "}"),
        201);
    List<String> out = new ArrayList<>();
    for (UUID leader : leaders) {
      out.add(groupOf(leader).toString());
    }
    return out;
  }

  private UUID groupOf(UUID participantId) {
    return jdbc
        .queryForList(
            "SELECT group_id FROM group_assignments WHERE participant_id = ?",
            UUID.class,
            participantId)
        .stream()
        .findFirst()
        .orElse(null);
  }

  private static String move(UUID participantId, String groupId) {
    return "{\"participantId\":\""
        + participantId
        + "\",\"fromGroupId\":null,\"toGroupId\":\""
        + groupId
        + "\"}";
  }

  private static String pair(UUID first, UUID second) {
    return "{\"participantIds\":[\"" + first + "\",\"" + second + "\"]}";
  }

  private static String path(World w) {
    return "/api/v1/operator/events/" + w.eventId + "/group-separations";
  }

  private String expect(MockHttpServletRequestBuilder request, int code) throws Exception {
    return mvc.perform(request)
        .andExpect(status().is(code))
        .andReturn()
        .getResponse()
        .getContentAsString();
  }

  private void problem(MockHttpServletRequestBuilder request, int code, String errorCode)
      throws Exception {
    String body =
        mvc.perform(request)
            .andExpect(status().is(code))
            .andExpect(jsonPath("$.code").value(errorCode))
            .andReturn()
            .getResponse()
            .getContentAsString();
    assertThat(body).doesNotContain("가가").doesNotContain("나나");
  }

  private static MockHttpServletRequestBuilder write(
      MockHttpServletRequestBuilder request, Cookie session, String body) {
    request.cookie(session, new Cookie("XSRF-TOKEN", CSRF)).header(CSRF_HEADER, CSRF);
    if (body != null) {
      request.contentType(MediaType.APPLICATION_JSON).content(body);
    }
    return request;
  }

  private int count(String sql, Object... args) {
    return jdbc.queryForObject(sql, Integer.class, args);
  }

  private void lifecycle(World w, String status) {
    jdbc.update("UPDATE events SET lifecycle_status = ? WHERE id = ?", status, w.eventId);
  }

  private void grant(World w, UUID userId) {
    jdbc.update(
        """
        INSERT INTO event_user_permissions (
          space_id, event_id, user_id, permission, effect, granted_by, granted_at)
        VALUES (?, ?, ?, ?, 'GRANT', ?, now())
        """,
        w.spaceId,
        w.eventId,
        userId,
        KEY,
        w.ownerId);
  }

  private Cookie login(UUID userId) throws Exception {
    Cookie cookie =
        mvc.perform(
                post("/api/v1/operator/auth/login")
                    .cookie(new Cookie("XSRF-TOKEN", CSRF))
                    .header(CSRF_HEADER, CSRF)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"userId\":\"" + userId + "\"}"))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getCookie("SCENE_SESSION");
    assertThat(cookie).isNotNull();
    return cookie;
  }

  private UUID user(String name) {
    UUID id = UUID.randomUUID();
    jdbc.update("INSERT INTO users (id, display_name) VALUES (?, ?)", id, name);
    return id;
  }

  /** A space with an ACTIVE event created by its owner, and its form. */
  private World world() throws Exception {
    UUID spaceId = UUID.randomUUID();
    jdbc.update("INSERT INTO spaces (id, name) VALUES (?, 'Home')", spaceId);
    UUID ownerId = user("Owner");
    jdbc.update(
        "INSERT INTO members (space_id, user_id, role) VALUES (?, ?, 'OWNER')", spaceId, ownerId);
    Cookie owner = login(ownerId);
    String created =
        expect(
            write(
                post("/api/v1/operator/spaces/" + spaceId + "/events"),
                owner,
                "{\"name\":\"수련회\"}"),
            201);
    UUID eventId = UUID.fromString(json.readTree(created).get("eventId").asString());
    jdbc.update("UPDATE events SET lifecycle_status = 'ACTIVE' WHERE id = ?", eventId);
    UUID formId =
        jdbc.queryForList("SELECT id FROM forms WHERE event_id = ?", UUID.class, eventId).stream()
            .findFirst()
            .orElse(null);
    if (formId == null) {
      formId = UUID.randomUUID();
      jdbc.update(
          "INSERT INTO forms (id, space_id, event_id) VALUES (?, ?, ?)", formId, spaceId, eventId);
    }
    return new World(spaceId, eventId, formId, owner, ownerId);
  }

  private final class World {
    final UUID spaceId;
    final UUID eventId;
    final UUID formId;
    final Cookie owner;
    final UUID ownerId;
    final List<UUID> participants = new ArrayList<>();
    final List<UUID> applications = new ArrayList<>();

    World(UUID spaceId, UUID eventId, UUID formId, Cookie owner, UUID ownerId) {
      this.spaceId = spaceId;
      this.eventId = eventId;
      this.formId = formId;
      this.owner = owner;
      this.ownerId = ownerId;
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

    /** A participant with one SUBMITTED application. */
    UUID participant(String name) {
      UUID id = UUID.randomUUID();
      String last4 = String.format("%04d", participants.size() + 1);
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
          "010-1000-" + last4,
          "h".repeat(64),
          last4);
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
      participants.add(id);
      applications.add(applicationId);
      return id;
    }
  }
}
