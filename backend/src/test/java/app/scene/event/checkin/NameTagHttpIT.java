package app.scene.event.checkin;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.common.web.RequestIdFilter;
import app.scene.support.PostgresTestcontainer;
import app.scene.support.StableText;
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

/** Name tags to print (명찰 인쇄, #963, 명찰 편집기 #990, DEC-119, api.md "명찰"). */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class NameTagHttpIT {

  private static final String OPERATOR_COOKIE = "SCENE_SESSION";
  private static final String CSRF_COOKIE = "XSRF-TOKEN";
  private static final String CSRF_HEADER = "X-XSRF-TOKEN";
  private static final String CSRF = "csrf-token";
  private static final String PHONE = "010-9876-5432";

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
  void tagsFollowPublishedGroupAndLeaderMarksInPrintOrderWithNoRoomAndNoQr() throws Exception {
    World w = world();
    UUID cho = w.participant("조은비", "94");
    UUID ga = w.participant("가온", "95");
    UUID na = w.participant("나래", null);
    UUID da = w.participant("다솜", "01");
    w.participant("마루", "02");
    UUID gone = w.participant("바다", "03");
    w.withdraw(gone);
    UUID g1 = UUID.randomUUID();
    UUID g2 = UUID.randomUUID();
    // 조은비 leads 2조, 가온 is its deputy (DEC-112); 1조 has no leader mark.
    w.publishGroups(
        List.of(new Placed(g2, "2조", List.of(cho, ga)), new Placed(g1, "1조", List.of(da, gone))),
        cho,
        ga);
    // A room publication exists but the tag has no room (user decision 2026-12-10): nothing of it
    // is sent.
    w.publishRooms(UUID.randomUUID(), "청년관 301", List.of(ga, da));
    assertThat(
            mvc.perform(get(path(w.eventId)).cookie(w.owner))
                .andReturn()
                .getResponse()
                .getHeader("Cache-Control"))
        .contains("no-store");
    JsonNode body = json.readTree(ok(get(path(w.eventId)).cookie(w.owner)));
    assertThat(body.propertyNames()).containsExactly("groupsPublishedAt", "groups", "items");
    assertThat(body.get("groupsPublishedAt").isNull()).isFalse();

    // groups in published board order (2조 first), only with tags; the withdrawn one is not counted
    assertThat(names(body.get("groups"), "name")).containsExactly("2조", "1조");
    assertThat(body.get("groups").get(0).get("count").asInt()).isEqualTo(2);
    assertThat(body.get("groups").get(1).get("count").asInt()).isEqualTo(1);

    // print order: 2조 by name, 1조, then unassigned by name. Withdrawn 바다 is absent.
    JsonNode items = body.get("items");
    assertThat(names(items, "name")).containsExactly("가온", "조은비", "다솜", "나래", "마루");
    JsonNode first = items.get(0);
    assertThat(first.propertyNames())
        .containsExactly("participantId", "name", "cohort", "group", "role");
    assertThat(first.get("group").get("name").asString()).isEqualTo("2조");
    assertThat(first.get("cohort").asString()).isEqualTo("95");
    assertThat(items.get(3).get("group").isNull()).isTrue();
    assertThat(items.get(3).get("cohort").isNull()).isTrue();
    assertThat(items.get(4).get("group").isNull()).isTrue();

    assertThat(first.get("role").asString()).isEqualTo("DEPUTY");
    assertThat(items.get(1).get("role").asString()).isEqualTo("LEADER");
    assertThat(items.get(2).get("role").isNull()).isTrue();
    assertThat(items.get(3).get("role").isNull()).isTrue();
    assertThat(StableText.of(body))
        .doesNotContain(PHONE)
        .doesNotContain("5432")
        .doesNotContain("바다")
        .doesNotContain("청년관")
        .doesNotContain("room")
        .doesNotContain("SCENE-CI1")
        .doesNotContain("code");
  }

  @Test
  void beforeAnyPublicationEveryoneIsUnassignedAndNothingIsWrittenButOneAudit() throws Exception {
    World w = world();
    w.participant("가온", "94");
    w.participant("나래", "95");
    int before = audits(w.eventId, "NAME_TAGS_READ");

    JsonNode body = json.readTree(ok(get(path(w.eventId)).cookie(w.owner)));
    assertThat(body.get("groupsPublishedAt").isNull()).isTrue();
    assertThat(body.get("groups").size()).isZero();
    assertThat(body.get("items").size()).isEqualTo(2);
    for (JsonNode item : body.get("items")) {
      assertThat(item.get("group").isNull()).isTrue();
    }

    assertThat(audits(w.eventId, "NAME_TAGS_READ")).isEqualTo(before + 1);
    String detail =
        jdbc.queryForObject(
            "SELECT detail::text FROM audit_logs WHERE event_id = ? AND action = 'NAME_TAGS_READ'",
            String.class,
            w.eventId);
    assertThat(detail).isEqualTo("{\"count\": 2}");
    assertThat(detail).doesNotContain("가온").doesNotContain("SCENE-CI1");
  }

  @Test
  void anEventWithNoParticipantsAnswersAnEmptyList() throws Exception {
    World w = world();
    JsonNode body = json.readTree(ok(get(path(w.eventId)).cookie(w.owner)));
    assertThat(body.get("items").size()).isZero();
    assertThat(body.get("groups").size()).isZero();
  }

  @Test
  void onlyParticipantReadHoldersOpenItAndOtherEventsAreNotFound() throws Exception {
    World w = world();
    w.participant("가온", "94");

    ok(get(path(w.eventId)).cookie(login(w.operator("Manager", "MANAGER"))));
    problem(get(path(w.eventId)).cookie(login(w.operator("Staff", "STAFF"))), 403, "FORBIDDEN");

    UUID revokedId = w.operator("Revoked", "MANAGER");
    w.permission(revokedId, "PARTICIPANT_READ", "REVOKE");
    problem(get(path(w.eventId)).cookie(login(revokedId)), 403, "FORBIDDEN");

    UUID grantedId = w.operator("Granted", "STAFF");
    w.permission(grantedId, "PARTICIPANT_READ", "GRANT");
    ok(get(path(w.eventId)).cookie(login(grantedId)));

    UUID adminId = user("Admin");
    member(w.spaceId, adminId, "ADMIN");
    ok(get(path(w.eventId)).cookie(login(adminId)));
    UUID memberId = user("Member");
    member(w.spaceId, memberId, "MEMBER");
    problem(get(path(w.eventId)).cookie(login(memberId)), 403, "FORBIDDEN");

    int denied = audits(w.eventId, "NAME_TAGS_READ");
    problem(get(path(w.eventId)).cookie(login(w.operator("Staff2", "STAFF"))), 403, "FORBIDDEN");
    assertThat(audits(w.eventId, "NAME_TAGS_READ")).isEqualTo(denied);

    World elsewhere = world();
    problem(get(path(w.eventId)).cookie(elsewhere.owner), 404, "RESOURCE_NOT_FOUND");
    mvc.perform(get(path(w.eventId))).andExpect(status().isUnauthorized());
  }

  // ---- helpers ----

  private record Placed(UUID groupId, String name, List<UUID> members) {}

  private static String path(UUID eventId) {
    return "/api/v1/operator/events/" + eventId + "/name-tags";
  }

  private static List<String> names(JsonNode array, String field) {
    List<String> out = new ArrayList<>();
    for (JsonNode item : array) {
      out.add(item.get(field).asString());
    }
    return out;
  }

  private int audits(UUID eventId, String action) {
    return jdbc.queryForObject(
        "SELECT count(*) FROM audit_logs WHERE event_id = ? AND action = ?",
        Integer.class,
        eventId,
        action);
  }

  private String ok(MockHttpServletRequestBuilder request) throws Exception {
    return mvc.perform(request)
        .andExpect(status().isOk())
        .andReturn()
        .getResponse()
        .getContentAsString();
  }

  private void problem(MockHttpServletRequestBuilder request, int httpStatus, String code)
      throws Exception {
    mvc.perform(request)
        .andExpect(status().is(httpStatus))
        .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
        .andExpect(jsonPath("$.code").value(code));
  }

  private Cookie login(UUID userId) throws Exception {
    Cookie cookie =
        mvc.perform(
                post("/api/v1/operator/auth/login")
                    .cookie(new Cookie(CSRF_COOKIE, CSRF))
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

  private UUID user(String name) {
    UUID id = UUID.randomUUID();
    jdbc.update("INSERT INTO users (id, display_name) VALUES (?, ?)", id, name);
    return id;
  }

  private void member(UUID spaceId, UUID userId, String role) {
    jdbc.update(
        "INSERT INTO members (space_id, user_id, role) VALUES (?, ?, ?)", spaceId, userId, role);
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
                    .cookie(owner, new Cookie(CSRF_COOKIE, CSRF))
                    .header(CSRF_HEADER, CSRF)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"name\":\"수련회\"}"))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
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

  private final class World {
    final UUID spaceId;
    final UUID eventId;
    final UUID formId;
    final UUID cohortField;
    final Cookie owner;
    final UUID ownerId;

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

    void permission(UUID userId, String permission, String effect) {
      jdbc.update(
          """
          INSERT INTO event_user_permissions (
            space_id, event_id, user_id, permission, effect, granted_by, granted_at)
          VALUES (?, ?, ?, ?, ?, ?, now())
          """,
          spaceId,
          eventId,
          userId,
          permission,
          effect,
          ownerId);
    }

    /** A participant with one SUBMITTED application. A null cohort stores no 또래 answer. */
    UUID participant(String name, String cohort) {
      UUID id = UUID.randomUUID();
      jdbc.update(
          """
          INSERT INTO participants (
            id, space_id, event_id, name, phone, phone_hash, phone_last4, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, '5432', now(), now())
          """,
          id,
          spaceId,
          eventId,
          name,
          PHONE,
          UUID.randomUUID().toString().replace("-", "") + "h".repeat(32));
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
      if (cohort != null) {
        jdbc.update(
            """
            INSERT INTO answers (id, space_id, event_id, application_id, field_id, value)
            VALUES (?, ?, ?, ?, ?, jsonb_build_object('text', ?::text))
            """,
            UUID.randomUUID(),
            spaceId,
            eventId,
            applicationId,
            cohortField,
            cohort);
      }
      return id;
    }

    void withdraw(UUID participantId) {
      jdbc.update(
          "UPDATE applications SET status = 'WITHDRAWN' WHERE participant_id = ?", participantId);
    }

    void publishGroups(List<Placed> groups) {
      publishGroups(groups, null, null);
    }

    void publishGroups(List<Placed> groups, UUID leader, UUID deputy) {
      StringBuilder snapshot = new StringBuilder("{\"groups\":[");
      for (int i = 0; i < groups.size(); i++) {
        Placed group = groups.get(i);
        if (i > 0) {
          snapshot.append(',');
        }
        snapshot
            .append("{\"groupId\":\"")
            .append(group.groupId())
            .append("\",\"name\":\"")
            .append(group.name())
            .append("\",\"sortOrder\":")
            .append(i)
            .append(",\"members\":[");
        for (int m = 0; m < group.members().size(); m++) {
          if (m > 0) {
            snapshot.append(',');
          }
          snapshot
              .append("{\"participantId\":\"")
              .append(group.members().get(m))
              .append("\",\"leader\":")
              .append(group.members().get(m).equals(leader))
              .append(",\"deputy\":")
              .append(group.members().get(m).equals(deputy))
              .append('}');
        }
        snapshot.append("]}");
      }
      snapshot.append("]}");
      jdbc.update(
          """
          INSERT INTO group_publications (
            id, space_id, event_id, board_version, snapshot, published_by, published_at)
          VALUES (?, ?, ?, 1, ?::jsonb, ?, now())
          """,
          UUID.randomUUID(),
          spaceId,
          eventId,
          snapshot.toString(),
          ownerId);
    }

    void publishRooms(UUID roomId, String name, List<UUID> members) {
      StringBuilder ids = new StringBuilder();
      for (UUID member : members) {
        if (ids.length() > 0) {
          ids.append(',');
        }
        ids.append('"').append(member).append('"');
      }
      String snapshot =
          "{\"rooms\":[{\"roomId\":\""
              + roomId
              + "\",\"name\":\""
              + name
              + "\",\"locationNote\":null,\"capacity\":null,\"genderOptionId\":null,"
              + "\"sortOrder\":0,\"memberIds\":["
              + ids
              + "]}]}";
      jdbc.update(
          """
          INSERT INTO room_publications (
            id, space_id, event_id, board_version, snapshot, published_by, published_at)
          VALUES (?, ?, ?, 1, ?::jsonb, ?, now())
          """,
          UUID.randomUUID(),
          spaceId,
          eventId,
          snapshot,
          ownerId);
    }
  }
}
