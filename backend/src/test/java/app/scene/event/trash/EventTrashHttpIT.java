package app.scene.event.trash;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.common.audit.AuditActions;
import app.scene.common.web.RequestIdFilter;
import app.scene.space.SpaceDeletion;
import app.scene.space.plan.SpacePlanMapper;
import app.scene.support.PostgresTestcontainer;
import jakarta.servlet.http.Cookie;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.HashSet;
import java.util.Set;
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

/**
 * #888, #905: a preparing or ended event goes to the trash, comes back, and is deleted for good
 * after 30 days.
 */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class EventTrashHttpIT {

  private static final String OPERATOR_COOKIE = "SCENE_SESSION";
  private static final String CSRF_COOKIE = "XSRF-TOKEN";
  private static final String CSRF_HEADER = "X-XSRF-TOKEN";
  private static final String CSRF = "csrf-token";

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired EventPurgeJob job;
  @Autowired Clock clock;
  @Autowired SpacePlanMapper plans;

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
  void adminTrashesAnEndedEventAndItLeavesEveryPath() throws Exception {
    Fixture fx = seed("ENDED");
    Cookie admin = login(fx.adminId);

    mvc.perform(write(delete(event(fx.eventId)), admin)).andExpect(status().isNoContent());

    assertThat(deletedBy(fx)).isEqualTo(fx.adminId);
    assertThat(auditCount(fx, AuditActions.EVENT_TRASHED)).isEqualTo(1);
    mvc.perform(get("/api/v1/operator/spaces/" + fx.spaceId + "/events").cookie(admin))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.page.totalItems").value(0));
    mvc.perform(get("/api/v1/operator/events").cookie(login(fx.ownerId)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.page.totalItems").value(0));
    mvc.perform(get(event(fx.eventId)).cookie(admin)).andExpect(status().isNotFound());
    mvc.perform(get(event(fx.eventId)).cookie(login(fx.ownerId))).andExpect(status().isNotFound());
    mvc.perform(get(event(fx.eventId) + "/lifecycle").cookie(login(fx.ownerId)))
        .andExpect(status().isNotFound());
    // Trashing twice: the event is no longer there to trash.
    mvc.perform(write(delete(event(fx.eventId)), admin)).andExpect(status().isNotFound());

    mvc.perform(get(trash(fx.spaceId)).cookie(admin))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items.length()").value(1))
        .andExpect(jsonPath("$.items[0].eventId").value(fx.eventId.toString()))
        .andExpect(jsonPath("$.items[0].name").value("수련회"))
        .andExpect(jsonPath("$.items[0].purgeAt").exists());
  }

  @Test
  void onlyAnOrganizationAdminMayTrashRestoreOrList() throws Exception {
    Fixture fx = seed("ENDED");
    // The event's own owner is only a member of the organization.
    problem(write(delete(event(fx.eventId)), login(fx.ownerId)), 403, "FORBIDDEN");
    problem(get(trash(fx.spaceId)).cookie(login(fx.ownerId)), 403, "FORBIDDEN");
    problem(write(delete(event(fx.eventId)), login(user("Stranger"))), 404, "RESOURCE_NOT_FOUND");
    assertThat(deletedBy(fx)).isNull();

    mvc.perform(write(delete(event(fx.eventId)), login(fx.adminId)))
        .andExpect(status().isNoContent());
    problem(write(post(event(fx.eventId) + "/restore"), login(fx.ownerId)), 403, "FORBIDDEN");
    assertThat(deletedBy(fx)).isEqualTo(fx.adminId);
  }

  @Test
  void aRunningEventIsRefused() throws Exception {
    Fixture fx = seed("ACTIVE");
    problem(write(delete(event(fx.eventId)), login(fx.adminId)), 409, "INVALID_STATE_TRANSITION");
    assertThat(deletedBy(fx)).isNull();
  }

  /**
   * #905: a mistaken preparing event can be deleted, comes back preparing, and frees its plan slot.
   */
  @Test
  void aPreparingEventGoesToTheTrashAndComesBackPreparing() throws Exception {
    Fixture fx = seed("DRAFT");
    Cookie admin = login(fx.adminId);
    assertThat(planCount(fx)).isEqualTo(1);

    mvc.perform(write(delete(event(fx.eventId)), admin)).andExpect(status().isNoContent());

    assertThat(deletedBy(fx)).isEqualTo(fx.adminId);
    assertThat(auditCount(fx, AuditActions.EVENT_TRASHED)).isEqualTo(1);
    assertThat(planCount(fx)).isZero();
    mvc.perform(get(event(fx.eventId)).cookie(admin)).andExpect(status().isNotFound());
    mvc.perform(get(trash(fx.spaceId)).cookie(admin))
        .andExpect(jsonPath("$.items.length()").value(1));

    mvc.perform(write(post(event(fx.eventId) + "/restore"), admin))
        .andExpect(status().isNoContent());

    assertThat(deletedBy(fx)).isNull();
    assertThat(planCount(fx)).isEqualTo(1);
    mvc.perform(get(event(fx.eventId)).cookie(admin)).andExpect(status().isOk());
    assertThat(lifecycle(fx)).isEqualTo("DRAFT");
  }

  @Test
  void aTrashedPreparingEventIsDeletedForGoodAfterThirtyDays() throws Exception {
    Fixture fx = seed("DRAFT");
    mvc.perform(write(delete(event(fx.eventId)), login(fx.adminId)))
        .andExpect(status().isNoContent());
    trashedAt(fx, clock.instant().minus(Duration.ofDays(30)).minusSeconds(1));

    job.purgeDue();

    assertThat(eventCount(fx)).isZero();
    assertThat(auditCount(fx, AuditActions.EVENT_PURGED)).isEqualTo(1);
  }

  @Test
  void restoreBringsTheEventBack() throws Exception {
    Fixture fx = seed("ARCHIVED");
    Cookie admin = login(fx.adminId);
    mvc.perform(write(delete(event(fx.eventId)), admin)).andExpect(status().isNoContent());

    mvc.perform(write(post(event(fx.eventId) + "/restore"), admin))
        .andExpect(status().isNoContent());

    assertThat(deletedBy(fx)).isNull();
    assertThat(auditCount(fx, AuditActions.EVENT_RESTORED)).isEqualTo(1);
    mvc.perform(get(event(fx.eventId)).cookie(admin)).andExpect(status().isOk());
    mvc.perform(get(trash(fx.spaceId)).cookie(admin))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items.length()").value(0));
    // Not in the trash any more.
    problem(write(post(event(fx.eventId) + "/restore"), admin), 404, "RESOURCE_NOT_FOUND");
  }

  @Test
  void theJobDeletesAnEventAndItsRowsAfterThirtyDays() throws Exception {
    Fixture due = seed("ENDED");
    Fixture recent = seed("ENDED");
    applicant(due);
    applicant(recent);
    Cookie dueAdmin = login(due.adminId);
    mvc.perform(write(delete(event(due.eventId)), dueAdmin)).andExpect(status().isNoContent());
    mvc.perform(write(delete(event(recent.eventId)), login(recent.adminId)))
        .andExpect(status().isNoContent());
    Instant now = clock.instant();
    trashedAt(due, now.minus(Duration.ofDays(30)).minusSeconds(1));
    trashedAt(recent, now.minus(Duration.ofDays(29)));

    job.purgeDue();

    assertThat(eventCount(due)).isZero();
    for (String table : EventPurge.TABLES) {
      assertThat(rows(table, due)).as(table).isZero();
    }
    assertThat(auditCount(due, AuditActions.EVENT_PURGED)).isEqualTo(1);
    assertThat(auditCount(due, AuditActions.EVENT_TRASHED)).isEqualTo(1);
    assertThat(eventCount(recent)).isEqualTo(1);
    assertThat(rows("participants", recent)).isEqualTo(1);
    assertThat(rows("answers", recent)).isEqualTo(1);

    job.purgeDue();
    assertThat(auditCount(due, AuditActions.EVENT_PURGED)).isEqualTo(1);
  }

  @Test
  void everyTableWithAnEventIdIsPurgedOrKeptOnPurpose() {
    Set<String> tables =
        new HashSet<>(
            jdbc.queryForList(
                """
                SELECT table_name FROM information_schema.columns
                WHERE table_schema = 'public' AND column_name = 'event_id'
                """,
                String.class));
    Set<String> covered = new HashSet<>(EventPurge.TABLES);
    covered.addAll(EventPurge.KEPT);
    assertThat(covered).isEqualTo(tables);
  }

  /** DEC-123: a space is deleted through the event purge list, its own list, then itself. */
  @Test
  void everyTableWithASpaceIdIsDeletedWithTheSpaceOrKeptOnPurpose() {
    Set<String> tables =
        new HashSet<>(
            jdbc.queryForList(
                """
                SELECT table_name FROM information_schema.columns
                WHERE table_schema = 'public' AND column_name = 'space_id'
                """,
                String.class));
    Set<String> covered = new HashSet<>(EventPurge.TABLES);
    covered.addAll(SpaceDeletion.TABLES);
    covered.addAll(SpaceDeletion.KEPT);
    covered.add("events");
    assertThat(covered).isEqualTo(tables);
  }

  private void applicant(Fixture fx) {
    UUID formId = UUID.randomUUID();
    UUID fieldId = UUID.randomUUID();
    UUID participantId = UUID.randomUUID();
    UUID applicationId = UUID.randomUUID();
    Timestamp now = Timestamp.from(clock.instant());
    jdbc.update(
        "INSERT INTO forms (id, space_id, event_id) VALUES (?, ?, ?)",
        formId,
        fx.spaceId,
        fx.eventId);
    jdbc.update(
        """
        INSERT INTO fields (id, space_id, event_id, form_id, kind, system_key, label, position,
                            answer_type, required)
        VALUES (?, ?, ?, ?, 'SYSTEM', 'NAME', '이름', 0, 'SHORT_TEXT', true)
        """,
        fieldId,
        fx.spaceId,
        fx.eventId,
        formId);
    jdbc.update(
        """
        INSERT INTO participants (id, space_id, event_id, name, phone, phone_hash, phone_last4,
                                  created_at, updated_at)
        VALUES (?, ?, ?, '김참가', '010-0000-1234', 'hash', '1234', ?, ?)
        """,
        participantId,
        fx.spaceId,
        fx.eventId,
        now,
        now);
    jdbc.update(
        """
        INSERT INTO applications (id, space_id, event_id, form_id, status, submitted_at,
                                  participant_id)
        VALUES (?, ?, ?, ?, 'SUBMITTED', ?, ?)
        """,
        applicationId,
        fx.spaceId,
        fx.eventId,
        formId,
        now,
        participantId);
    jdbc.update(
        """
        INSERT INTO answers (id, space_id, event_id, application_id, field_id, value)
        VALUES (?, ?, ?, ?, ?, '"김참가"'::jsonb)
        """,
        UUID.randomUUID(),
        fx.spaceId,
        fx.eventId,
        applicationId,
        fieldId);
    jdbc.update(
        """
        INSERT INTO checkins (id, space_id, event_id, participant_id, status, method,
                              checked_in_at, checked_in_by)
        VALUES (?, ?, ?, ?, 'CHECKED_IN', 'MANUAL', ?, ?)
        """,
        UUID.randomUUID(),
        fx.spaceId,
        fx.eventId,
        participantId,
        now,
        fx.ownerId);
    jdbc.update(
        "INSERT INTO tasks (id, space_id, event_id, title, status) VALUES (?, ?, ?, 'task', 'TODO')",
        UUID.randomUUID(),
        fx.spaceId,
        fx.eventId);
  }

  private void problem(MockHttpServletRequestBuilder request, int httpStatus, String code)
      throws Exception {
    mvc.perform(request)
        .andExpect(status().is(httpStatus))
        .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
        .andExpect(jsonPath("$.code").value(code));
  }

  private static MockHttpServletRequestBuilder write(
      MockHttpServletRequestBuilder request, Cookie session) {
    return request.cookie(session, new Cookie(CSRF_COOKIE, CSRF)).header(CSRF_HEADER, CSRF);
  }

  private static String event(UUID eventId) {
    return "/api/v1/operator/events/" + eventId;
  }

  private static String trash(UUID spaceId) {
    return "/api/v1/operator/spaces/" + spaceId + "/events/trash";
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

  private Fixture seed(String lifecycle) {
    Fixture fx = new Fixture(UUID.randomUUID(), UUID.randomUUID(), user("Admin"), user("Owner"));
    jdbc.update("INSERT INTO spaces (id, name) VALUES (?, 'space')", fx.spaceId);
    member(fx.spaceId, fx.adminId, "ADMIN");
    member(fx.spaceId, fx.ownerId, "MEMBER");
    jdbc.update(
        """
        INSERT INTO events (id, space_id, name, lifecycle_status, lifecycle_version)
        VALUES (?, ?, '수련회', ?, 0)
        """,
        fx.eventId,
        fx.spaceId,
        lifecycle);
    jdbc.update(
        "INSERT INTO event_users (space_id, event_id, user_id, role) VALUES (?, ?, ?, 'OWNER')",
        fx.spaceId,
        fx.eventId,
        fx.ownerId);
    return fx;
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

  private void trashedAt(Fixture fx, Instant at) {
    jdbc.update("UPDATE events SET deleted_at = ? WHERE id = ?", Timestamp.from(at), fx.eventId);
  }

  private UUID deletedBy(Fixture fx) {
    return jdbc.queryForObject(
        "SELECT deleted_by FROM events WHERE id = ?", UUID.class, fx.eventId);
  }

  private long planCount(Fixture fx) {
    return plans.countActiveEvents(fx.spaceId);
  }

  private String lifecycle(Fixture fx) {
    return jdbc.queryForObject(
        "SELECT lifecycle_status FROM events WHERE id = ?", String.class, fx.eventId);
  }

  private int eventCount(Fixture fx) {
    return jdbc.queryForObject(
        "SELECT count(*) FROM events WHERE id = ?", Integer.class, fx.eventId);
  }

  private int rows(String table, Fixture fx) {
    return jdbc.queryForObject(
        "SELECT count(*) FROM " + table + " WHERE event_id = ?", Integer.class, fx.eventId);
  }

  private int auditCount(Fixture fx, String action) {
    return jdbc.queryForObject(
        "SELECT count(*) FROM audit_logs WHERE event_id = ? AND action = ?",
        Integer.class,
        fx.eventId,
        action);
  }

  private record Fixture(UUID spaceId, UUID eventId, UUID adminId, UUID ownerId) {}
}
