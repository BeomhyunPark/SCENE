package app.scene.event.lifecycle;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.common.web.RequestIdFilter;
import app.scene.support.CheckIns;
import app.scene.support.ParticipantSessions;
import app.scene.support.PostgresTestcontainer;
import jakarta.servlet.http.Cookie;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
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
 * The #917 migration (DEC-111 §9): ACTIVE events whose first day has not come go back to DRAFT,
 * with their registration as it was. The migration file itself runs here on rows written in the
 * shape older code left them, and the people who had applied keep their session, application, edit
 * and QR. Found by its description, so renumbering it before merge needs no change.
 */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class ActiveBeforeFirstDayMigrationIT {

  private static final String MIGRATION =
      "classpath:db/migration/V*__active_before_first_day_to_draft.sql";
  private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");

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
  void flywayAppliedIt() {
    assertThat(
            jdbc.queryForObject(
                "SELECT success FROM flyway_schema_history"
                    + " WHERE description = 'active before first day to draft'",
                Boolean.class))
        .isTrue();
  }

  @Test
  void eventsBeforeTheirFirstDayGoBackToDraftAndTheirApplicantsKeepEverything() throws Exception {
    LocalDate today = LocalDate.now(SEOUL);
    UUID spaceId = UUID.randomUUID();
    jdbc.update("INSERT INTO spaces (id, name) VALUES (?, 'Home')", spaceId);
    UUID owner = user("Owner");
    UUID activator = user("Activator");
    UUID reopener = user("Reopener");
    jdbc.update(
        "INSERT INTO members (space_id, user_id, role) VALUES (?, ?, 'OWNER')", spaceId, owner);

    // Applications opened in December for a January event: ACTIVE since then.
    UUID retreat = event(spaceId, "ACTIVE", 3, today.plusDays(40), owner);
    transition(spaceId, retreat, "ACTIVATE", activator);
    UUID form = form(spaceId, retreat, true, true);
    UUID applicant = participant(spaceId, retreat, form, "김하늘");
    Cookie session = ParticipantSessions.open(jdbc, spaceId, retreat, applicant);

    UUID dateless = event(spaceId, "ACTIVE", 1, null, owner);
    UUID reopened = event(spaceId, "ACTIVE", 4, today.plusDays(3), owner);
    transition(spaceId, reopened, "REOPEN", reopener);
    UUID trashed = event(spaceId, "ACTIVE", 1, today.plusDays(5), owner);
    jdbc.update(
        "UPDATE events SET deleted_at = now(), deleted_by = ? WHERE id = ?", owner, trashed);

    // Left as they are: a rehearsal with a check-in row, one already on its first day, and the
    // other states.
    UUID rehearsed = event(spaceId, "ACTIVE", 1, today.plusDays(10), owner);
    UUID rehearsalForm = form(spaceId, rehearsed, false, false);
    UUID arrived = participant(spaceId, rehearsed, rehearsalForm, "리허설");
    CheckIns.arrive(jdbc, spaceId, rehearsed, arrived);
    // Cancelled since, yet the row is there: the rehearsal keeps its ACTIVE state.
    jdbc.update(
        "UPDATE checkins SET status = 'CANCELLED', cancelled_at = now(), cancelled_by = ?"
            + " WHERE event_id = ?",
        owner,
        rehearsed);
    UUID onTheDay = event(spaceId, "ACTIVE", 1, today, owner);
    UUID draft = event(spaceId, "DRAFT", 0, today.plusDays(10), owner);
    UUID ended = event(spaceId, "ENDED", 2, today.plusDays(10), owner);

    runMigration();

    assertThat(state(retreat)).isEqualTo("DRAFT 4");
    assertThat(state(dateless)).isEqualTo("DRAFT 2");
    assertThat(state(reopened)).isEqualTo("DRAFT 5");
    assertThat(state(trashed)).isEqualTo("DRAFT 2");
    assertThat(state(rehearsed)).isEqualTo("ACTIVE 1");
    assertThat(state(onTheDay)).isEqualTo("ACTIVE 1");
    assertThat(state(draft)).isEqualTo("DRAFT 0");
    assertThat(state(ended)).isEqualTo("ENDED 2");

    // One audit line each, by the last ACTIVATE, else REOPEN, else an event OWNER.
    assertThat(auditActor(retreat)).isEqualTo(activator);
    assertThat(auditActor(reopened)).isEqualTo(reopener);
    assertThat(auditActor(dateless)).isEqualTo(owner);
    JsonNode detail =
        json.readTree(
            jdbc.queryForObject(
                "SELECT detail::text FROM audit_logs WHERE event_id = ?"
                    + " AND action = 'EVENT_RETURNED_TO_DRAFT'",
                String.class,
                retreat));
    assertThat(detail.get("cause").asString()).isEqualTo("MIGRATION_917");
    assertThat(detail.get("from").asString()).isEqualTo("ACTIVE");
    assertThat(detail.get("to").asString()).isEqualTo("DRAFT");
    for (UUID kept : new UUID[] {rehearsed, onTheDay, draft, ended}) {
      assertThat(audits(kept)).isZero();
    }
    // Not a lifecycle command: no transition row is added.
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM event_lifecycle_transitions WHERE event_id = ?",
                Integer.class,
                retreat))
        .isEqualTo(1);

    // Registration stays exactly as it was (user decision 3).
    assertThat(
            jdbc.queryForMap(
                "SELECT accepting_applications, accepting_edits FROM forms WHERE id = ?", form))
        .isEqualTo(Map.of("accepting_applications", true, "accepting_edits", true));

    // The applicant keeps signing in, editing, and seeing the QR; the form keeps taking people.
    ok(get("/api/v1/participant/me").cookie(session));
    JsonNode mine = json.readTree(ok(get("/api/v1/participant/application").cookie(session)));
    assertThat(mine.get("acceptingEdits").asBoolean()).isTrue();
    JsonNode qr = json.readTree(ok(get("/api/v1/participant/check-in").cookie(session)));
    assertThat(qr.get("status").asString()).isEqualTo("AVAILABLE");
    assertThat(qr.get("code").asString()).startsWith("SCENE-CI1.");
    ok(get("/api/v1/public/events/" + retreat + "/forms/" + form));

    // Running it again finds nothing.
    runMigration();
    assertThat(audits(retreat)).isEqualTo(1);
    assertThat(state(retreat)).isEqualTo("DRAFT 4");
  }

  private void runMigration() throws Exception {
    Resource[] found = new PathMatchingResourcePatternResolver().getResources(MIGRATION);
    assertThat(found).hasSize(1);
    jdbc.execute(found[0].getContentAsString(StandardCharsets.UTF_8));
  }

  private String ok(MockHttpServletRequestBuilder request) throws Exception {
    return mvc.perform(request.header("X-Request-Id", "req-migration"))
        .andExpect(status().isOk())
        .andReturn()
        .getResponse()
        .getContentAsString();
  }

  private String state(UUID eventId) {
    return jdbc.queryForObject(
        "SELECT lifecycle_status || ' ' || lifecycle_version FROM events WHERE id = ?",
        String.class,
        eventId);
  }

  private UUID auditActor(UUID eventId) {
    return jdbc.queryForObject(
        "SELECT actor_user_id FROM audit_logs WHERE event_id = ?"
            + " AND action = 'EVENT_RETURNED_TO_DRAFT'",
        UUID.class,
        eventId);
  }

  private int audits(UUID eventId) {
    return jdbc.queryForObject(
        "SELECT count(*) FROM audit_logs WHERE event_id = ? AND action = 'EVENT_RETURNED_TO_DRAFT'",
        Integer.class,
        eventId);
  }

  private UUID user(String name) {
    UUID id = UUID.randomUUID();
    jdbc.update("INSERT INTO users (id, display_name) VALUES (?, ?)", id, name);
    return id;
  }

  private UUID event(UUID spaceId, String status, int version, LocalDate start, UUID ownerId) {
    UUID id = UUID.randomUUID();
    jdbc.update(
        "INSERT INTO events (id, space_id, name, lifecycle_status, lifecycle_version, start_date,"
            + " end_date) VALUES (?, ?, '수련회', ?, ?, ?, ?)",
        id,
        spaceId,
        status,
        version,
        start,
        start == null ? null : start.plusDays(2));
    jdbc.update(
        "INSERT INTO event_users (space_id, event_id, user_id, role) VALUES (?, ?, ?, 'OWNER')",
        spaceId,
        id,
        ownerId);
    return id;
  }

  private void transition(UUID spaceId, UUID eventId, String command, UUID actor) {
    jdbc.update(
        """
        INSERT INTO event_lifecycle_transitions (
          id, space_id, event_id, command, from_status, to_status, actor_user_id, acted_as,
          occurred_at)
        VALUES (?, ?, ?, ?, 'DRAFT', 'ACTIVE', ?, 'EVENT_OWNER', now())
        """,
        UUID.randomUUID(),
        spaceId,
        eventId,
        command,
        actor);
  }

  private UUID form(UUID spaceId, UUID eventId, boolean accepting, boolean edits) {
    UUID id = UUID.randomUUID();
    jdbc.update(
        "INSERT INTO forms (id, space_id, event_id, accepting_applications, accepting_edits)"
            + " VALUES (?, ?, ?, ?, ?)",
        id,
        spaceId,
        eventId,
        accepting,
        edits);
    return id;
  }

  private UUID participant(UUID spaceId, UUID eventId, UUID formId, String name) {
    UUID id = UUID.randomUUID();
    jdbc.update(
        """
        INSERT INTO participants (
          id, space_id, event_id, name, phone, phone_hash, phone_last4, created_at, updated_at)
        VALUES (?, ?, ?, ?, '010-1234-5678', ?, '5678', now(), now())
        """,
        id,
        spaceId,
        eventId,
        name,
        "h".repeat(64));
    jdbc.update(
        """
        INSERT INTO applications (
          id, space_id, event_id, form_id, status, submitted_at, participant_id)
        VALUES (?, ?, ?, ?, 'SUBMITTED', now(), ?)
        """,
        UUID.randomUUID(),
        spaceId,
        eventId,
        formId,
        id);
    return id;
  }
}
