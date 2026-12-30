package app.scene.event.privacycleanup;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.common.audit.AuditActions;
import app.scene.common.web.RequestIdFilter;
import app.scene.support.PostgresTestcontainer;
import jakarta.servlet.http.Cookie;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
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
 * DEC-113 (#970): the event OWNER deletes the participants' personal data of an ended event in one
 * go. Afterwards no table in the database holds the name, phone, answers, memo or notification
 * text, survey answer, departure or ride placement, while the event, its groups, rooms, rides,
 * survey questions and tasks and the anonymous numbers stay.
 */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class PrivacyCleanupHttpIT {

  private static final String OPERATOR_COOKIE = "SCENE_SESSION";
  private static final String CSRF_COOKIE = "XSRF-TOKEN";
  private static final String CSRF_HEADER = "X-XSRF-TOKEN";
  private static final String CSRF = "csrf-token";

  /** New for each test method, so rows other tests leave in the shared database never match. */
  private final String token = UUID.randomUUID().toString().substring(0, 8);

  private final String name = "비밀가람" + token;
  private final String phone = "010-" + token;
  private final String birth = "1990-01-01-" + token;
  private final String memo = "알레르기-메모-" + token;
  private static final String EVENT_NAME = "2027 겨울 수련회";

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired Clock clock;
  @Autowired PrivacyCleanupService service;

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
  void ownerDeletesEveryPersonalValueAndTheNumbersStay() throws Exception {
    Fixture fx = seed("ENDED");
    UUID everything = person(fx, name, phone, true);
    person(fx, "다른참가" + token, "011-" + token, false);
    Cookie owner = login(fx.ownerId);

    mvc.perform(get(path(fx)).cookie(owner))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.eventStatus").value("ENDED"))
        .andExpect(jsonPath("$.participants").value(2))
        .andExpect(jsonPath("$.lastRun").doesNotExist());
    report(fx, owner, 2, 1, false);

    mvc.perform(write(post(path(fx)), owner).content("{\"eventName\":\" " + EVENT_NAME + " \"}"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.participants").value(0))
        .andExpect(jsonPath("$.lastRun.executedByDisplayName").value("Owner"))
        .andExpect(jsonPath("$.lastRun.deletedParticipants").value(2))
        .andExpect(jsonPath("$.lastRun.kept.submitted").value(2))
        .andExpect(jsonPath("$.lastRun.kept.checkedIn").value(1))
        .andExpect(jsonPath("$.lastRun.kept.groups").value(1))
        .andExpect(jsonPath("$.lastRun.kept.rooms").value(1));

    for (String table : PrivacyCleanupTables.CLEARED) {
      assertThat(rows(table, fx)).as(table).isZero();
    }
    for (String needle :
        List.of(name, phone, birth, memo, "다른참가" + token, "011-" + token, everything.toString())) {
      assertThat(tablesHolding(needle)).as(needle).isEmpty();
    }
    // What is not a person stays: the event, its questions, groups, rooms, rides, survey questions
    // and tasks.
    assertThat(rows("fields", fx)).isEqualTo(1);
    assertThat(rows("groups", fx)).isEqualTo(1);
    assertThat(rows("rooms", fx)).isEqualTo(1);
    assertThat(rows("rides", fx)).isEqualTo(1);
    assertThat(rows("event_surveys", fx)).isEqualTo(1);
    assertThat(rows("tasks", fx)).isEqualTo(1);
    Map<String, Object> audit =
        jdbc.queryForMap(
            "SELECT actor_user_id, detail::text AS detail FROM audit_logs"
                + " WHERE event_id = ? AND action = ?",
            fx.eventId,
            AuditActions.EVENT_PRIVACY_CLEANED);
    assertThat(audit.get("actor_user_id")).isEqualTo(fx.ownerId);
    assertThat((String) audit.get("detail")).contains("\"participants\": 2");

    // Read again later: the run and the numbers are still there.
    mvc.perform(get(path(fx)).cookie(owner))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.participants").value(0))
        .andExpect(jsonPath("$.lastRun.kept.submitted").value(2));

    // 결과 보고서 (DEC-183) keeps its numbers, also after a second run that found nobody new.
    report(fx, owner, 2, 1, true);
    mvc.perform(write(post(path(fx)), owner).content(body(EVENT_NAME))).andExpect(status().isOk());
    report(fx, owner, 2, 1, true);
  }

  private void report(Fixture fx, Cookie as, int applied, int attended, boolean cleared)
      throws Exception {
    mvc.perform(get("/api/v1/operator/events/" + fx.eventId + "/report").cookie(as))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.applied").value(applied))
        .andExpect(jsonPath("$.attended").value(attended))
        .andExpect(jsonPath("$.peopleCleared").value(cleared));
  }

  @Test
  void anOrganizationOwnerMayRunItAnArchivedEventToo() throws Exception {
    Fixture fx = seed("ARCHIVED");
    person(fx, name, phone, false);
    UUID orgOwner = user("Org");
    member(fx.spaceId, orgOwner, "OWNER");

    mvc.perform(write(post(path(fx)), login(orgOwner)).content(body(EVENT_NAME)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.participants").value(0));
    assertThat(rows("participants", fx)).isZero();
  }

  @Test
  void othersAreRefusedAndNothingIsDeleted() throws Exception {
    Fixture fx = seed("ENDED");
    person(fx, name, phone, false);
    UUID manager = user("Manager");
    member(fx.spaceId, manager, "MEMBER");
    operator(fx, manager, "MANAGER");
    UUID admin = user("Admin");
    member(fx.spaceId, admin, "ADMIN");

    problem(write(post(path(fx)), login(manager)).content(body(EVENT_NAME)), 403, "FORBIDDEN");
    problem(get(path(fx)).cookie(login(manager)), 403, "FORBIDDEN");
    problem(write(post(path(fx)), login(admin)).content(body(EVENT_NAME)), 403, "FORBIDDEN");
    problem(
        write(post(path(fx)), login(user("Stranger"))).content(body(EVENT_NAME)),
        404,
        "RESOURCE_NOT_FOUND");
    assertThat(rows("participants", fx)).isEqualTo(1);
  }

  @Test
  void aRunningEventAndAWrongNameAreRefused() throws Exception {
    Fixture active = seed("ACTIVE");
    person(active, name, phone, false);
    problem(
        write(post(path(active)), login(active.ownerId)).content(body(EVENT_NAME)),
        409,
        "INVALID_STATE_TRANSITION");
    assertThat(rows("participants", active)).isEqualTo(1);

    Fixture ended = seed("ENDED");
    person(ended, name, phone, false);
    Cookie owner = login(ended.ownerId);
    problem(write(post(path(ended)), owner).content(body("2027 겨울")), 400, "VALIDATION_FAILED");
    problem(write(post(path(ended)), owner).content("{}"), 400, "VALIDATION_FAILED");
    assertThat(rows("participants", ended)).isEqualTo(1);
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM audit_logs WHERE event_id = ? AND action = ?",
                Integer.class,
                ended.eventId,
                AuditActions.EVENT_PRIVACY_CLEANED))
        .isZero();
  }

  @Test
  void everyTableWithAnEventIdIsClearedOrKeptOnPurpose() {
    Set<String> tables =
        new HashSet<>(
            jdbc.queryForList(
                """
                SELECT table_name FROM information_schema.columns
                WHERE table_schema = 'public' AND column_name = 'event_id'
                """,
                String.class));
    Set<String> covered = new HashSet<>(PrivacyCleanupTables.CLEARED);
    assertThat(covered).doesNotContainAnyElementsOf(PrivacyCleanupTables.KEPT);
    covered.addAll(PrivacyCleanupTables.KEPT);
    assertThat(covered).isEqualTo(tables);
  }

  /** Every public table whose rows, as text, contain {@code needle}. */
  private List<String> tablesHolding(String needle) {
    List<String> tables =
        jdbc.queryForList(
            """
            SELECT table_name FROM information_schema.tables
            WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
            """,
            String.class);
    return tables.stream()
        .filter(
            table ->
                jdbc.queryForObject(
                        "SELECT count(*) FROM " + table + " t WHERE t::text LIKE ?",
                        Integer.class,
                        "%" + needle + "%")
                    > 0)
        .toList();
  }

  /**
   * One person with everything that can point at them: application and answers, memo, check-in,
   * group and room, a phone view log, a notification, a session, and a roster sheet cell.
   */
  // ------------------------------------------------------------ 보관 기간 (#1395, DEC-153)

  @Test
  void theOwnerShortensTheRetentionButCannotLengthenItOnceSomeoneApplied() throws Exception {
    Fixture fx = seed("ENDED");
    LocalDate today = today();
    LocalDate end = today.minusDays(10);
    jdbc.update("UPDATE events SET end_date = ? WHERE id = ?", end, fx.eventId);
    Cookie owner = login(fx.ownerId);

    // Nobody yet: no delete day, and any period may be chosen.
    mvc.perform(get(path(fx)).cookie(owner))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.retentionMonths").value(12))
        .andExpect(jsonPath("$.deleteOn").doesNotExist());
    person(fx, name, phone, false);
    mvc.perform(get(path(fx)).cookie(owner))
        .andExpect(jsonPath("$.deleteOn").value(end.plusMonths(12).toString()));

    mvc.perform(write(put(path(fx) + "/retention"), owner).content("{\"months\":1}"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.retentionMonths").value(1))
        .andExpect(jsonPath("$.deleteOn").value(end.plusMonths(1).toString()));
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM audit_logs WHERE event_id = ? AND action = ?",
                Long.class,
                fx.eventId,
                AuditActions.EVENT_PRIVACY_RETENTION_CHANGED))
        .isEqualTo(1);

    // They agreed to 1 month: it cannot grow back to a year. 5 is not a choice.
    mvc.perform(write(put(path(fx) + "/retention"), owner).content("{\"months\":12}"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
    mvc.perform(write(put(path(fx) + "/retention"), owner).content("{\"months\":5}"))
        .andExpect(status().isBadRequest());

    // Shortened so the day would be past: never sooner than a week from today.
    jdbc.update("UPDATE events SET privacy_retention_months = 3 WHERE id = ?", fx.eventId);
    jdbc.update("UPDATE events SET end_date = ? WHERE id = ?", today.minusMonths(2), fx.eventId);
    mvc.perform(write(put(path(fx) + "/retention"), owner).content("{\"months\":1}"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.deleteOn").value(today.plusDays(7).toString()));

    // A manager may not change it.
    UUID manager = user("Manager");
    operator(fx, manager, "MANAGER");
    mvc.perform(write(put(path(fx) + "/retention"), login(manager)).content("{\"months\":1}"))
        .andExpect(status().isForbidden());
  }

  @Test
  void theDeleteRunsByItselfAWeekAfterTheOwnersWereTold() throws Exception {
    Fixture fx = seed("ENDED");
    jdbc.update("UPDATE events SET end_date = ? WHERE id = ?", today().minusDays(400), fx.eventId);
    person(fx, name, phone, true);
    PrivacyDueEvent due = new PrivacyDueEvent(fx.eventId, fx.spaceId);
    Instant now = clock.instant();

    // The day has passed, but nobody was told: nothing is deleted yet.
    assertThat(service.dueNow(now)).doesNotContain(due);
    assertThat(service.dueSoon(now)).contains(due);
    service.warn(due, now);
    assertThat(notifications(fx, "PRIVACY_DELETE_SOON")).isEqualTo(1);
    service.warn(due, now);
    assertThat(notifications(fx, "PRIVACY_DELETE_SOON")).isEqualTo(1);
    assertThat(service.dueSoon(now)).doesNotContain(due);
    assertThat(service.dueNow(now.plus(Duration.ofDays(6)))).doesNotContain(due);

    Instant later = now.plus(Duration.ofDays(7));
    assertThat(service.dueNow(later)).contains(due);
    service.deleteDue(due, later);

    for (String table : PrivacyCleanupTables.CLEARED) {
      if (!table.equals("notifications")) {
        assertThat(rows(table, fx)).as(table).isZero();
      }
    }
    for (String needle : List.of(name, phone, birth, memo)) {
      assertThat(tablesHolding(needle)).as(needle).isEmpty();
    }
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM event_privacy_cleanups WHERE event_id = ?"
                    + " AND executed_by IS NULL",
                Long.class,
                fx.eventId))
        .isEqualTo(1);
    // Told after the delete, so it stays in the OWNER's list.
    assertThat(notifications(fx, "PRIVACY_DELETED")).isEqualTo(1);
    assertThat(service.dueNow(later)).doesNotContain(due);
    mvc.perform(get(path(fx)).cookie(login(fx.ownerId)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.participants").value(0))
        .andExpect(jsonPath("$.deleteOn").doesNotExist())
        .andExpect(jsonPath("$.lastRun.executedByDisplayName").doesNotExist())
        .andExpect(jsonPath("$.lastRun.deletedParticipants").value(1));
  }

  @Test
  void anEventThatExistedBeforeTheMigrationWaitsItsThirtyDays() {
    Fixture fx = seed("ARCHIVED");
    LocalDate today = today();
    jdbc.update(
        "UPDATE events SET end_date = ?, privacy_delete_not_before = ? WHERE id = ?",
        today.minusYears(3),
        today.plusDays(30),
        fx.eventId);
    person(fx, name, phone, false);
    PrivacyDueEvent due = new PrivacyDueEvent(fx.eventId, fx.spaceId);
    Instant now = clock.instant();

    assertThat(service.dueSoon(now)).doesNotContain(due);
    assertThat(service.dueSoon(now.plus(Duration.ofDays(23)))).contains(due);
    // A trashed event is left to the trash's own 30 days.
    jdbc.update(
        "UPDATE events SET deleted_at = now(), deleted_by = ? WHERE id = ?",
        fx.ownerId,
        fx.eventId);
    assertThat(service.dueSoon(now.plus(Duration.ofDays(23)))).doesNotContain(due);
  }

  private LocalDate today() {
    return LocalDate.ofInstant(clock.instant(), ZoneId.of("Asia/Seoul"));
  }

  private long notifications(Fixture fx, String kind) {
    return jdbc.queryForObject(
        "SELECT count(*) FROM notifications WHERE event_id = ? AND kind = ?",
        Long.class,
        fx.eventId,
        kind);
  }

  private UUID person(Fixture fx, String who, String number, boolean everything) {
    UUID participantId = UUID.randomUUID();
    UUID applicationId = UUID.randomUUID();
    Timestamp now = Timestamp.from(clock.instant());
    jdbc.update(
        """
        INSERT INTO participants (id, space_id, event_id, name, phone, phone_hash, phone_last4,
                                  phone_key, pin_hash, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 'hash', ?, ?, 'pin-hash', ?, ?)
        """,
        participantId,
        fx.spaceId,
        fx.eventId,
        who,
        number,
        number.substring(number.length() - 4),
        "key-" + participantId,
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
        fx.formId,
        now,
        participantId);
    jdbc.update(
        """
        INSERT INTO answers (id, space_id, event_id, application_id, field_id, value)
        VALUES (?, ?, ?, ?, ?, to_jsonb(?::text))
        """,
        UUID.randomUUID(),
        fx.spaceId,
        fx.eventId,
        applicationId,
        fx.fieldId,
        who + " " + number + " " + birth);
    if (!everything) {
      return participantId;
    }
    jdbc.update(
        """
        INSERT INTO application_operations (application_id, space_id, event_id, memo, version,
                                            updated_by, updated_at)
        VALUES (?, ?, ?, ?, 1, ?, ?)
        """,
        applicationId,
        fx.spaceId,
        fx.eventId,
        memo,
        fx.ownerId,
        now);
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
        """
        INSERT INTO group_assignments (space_id, event_id, participant_id, group_id, leader,
                                       position, updated_by, updated_at)
        VALUES (?, ?, ?, ?, true, 0, ?, ?)
        """,
        fx.spaceId,
        fx.eventId,
        participantId,
        fx.groupId,
        fx.ownerId,
        now);
    jdbc.update(
        """
        INSERT INTO room_assignments (space_id, event_id, participant_id, night, room_id, basis,
                                      basis_at, updated_by, updated_at)
        VALUES (?, ?, ?, 0, ?, '{}'::jsonb, ?, ?, ?)
        """,
        fx.spaceId,
        fx.eventId,
        participantId,
        fx.roomId,
        now,
        fx.ownerId,
        now);
    jdbc.update(
        """
        INSERT INTO privacy_logs (id, space_id, event_id, action, actor_kind, actor_user_id,
                                  subject_participant_id, channel, occurred_at)
        VALUES (?, ?, ?, 'CONTACT_VIEW', 'OPERATOR', ?, ?, 'test', ?)
        """,
        UUID.randomUUID(),
        fx.spaceId,
        fx.eventId,
        fx.ownerId,
        participantId,
        now);
    jdbc.update(
        """
        INSERT INTO notifications (id, space_id, event_id, recipient_kind, recipient_user_id, kind,
                                   target_type, title, body, created_at)
        VALUES (?, ?, ?, 'OPERATOR', ?, 'APPLICATION', 'APPLICATION', ?, ?, ?)
        """,
        UUID.randomUUID(),
        fx.spaceId,
        fx.eventId,
        fx.ownerId,
        who + " 신청",
        number,
        now);
    jdbc.update(
        """
        INSERT INTO event_roster_sheets (event_id, space_id, doc, version, updated_by, updated_at)
        VALUES (?, ?, jsonb_build_object('cells', jsonb_build_object('A1', ?::text)), 1, ?, ?)
        """,
        fx.eventId,
        fx.spaceId,
        who + " " + memo,
        fx.ownerId,
        now);
    // Survey answer (DEC-116), departure (DEC-117) with who picked the person up (DEC-133) and ride
    // placement (DEC-118).
    jdbc.update(
        """
        INSERT INTO event_survey_responses (id, space_id, event_id, participant_id, answers,
                                            submitted_at, updated_at)
        VALUES (?, ?, ?, ?, jsonb_build_array(jsonb_build_object('value', ?::text)), ?, ?)
        """,
        UUID.randomUUID(),
        fx.spaceId,
        fx.eventId,
        participantId,
        who + " " + memo,
        now,
        now);
    UUID departureId = UUID.randomUUID();
    jdbc.update(
        """
        INSERT INTO departures (id, space_id, event_id, participant_id, status, method,
                                departed_at, departed_by, picked_up_by)
        VALUES (?, ?, ?, ?, 'DEPARTED', 'MANUAL', ?, ?, ?)
        """,
        departureId,
        fx.spaceId,
        fx.eventId,
        participantId,
        now,
        fx.ownerId,
        who + " 엄마");
    jdbc.update(
        """
        INSERT INTO departure_logs (id, space_id, event_id, departure_id, participant_id, action,
                                    method, actor_user_id, idempotency_key, created_at,
                                    picked_up_by)
        VALUES (?, ?, ?, ?, ?, 'DEPARTED', 'MANUAL', ?, ?, ?, ?)
        """,
        UUID.randomUUID(),
        fx.spaceId,
        fx.eventId,
        departureId,
        participantId,
        fx.ownerId,
        "dep-" + participantId,
        now,
        who + " 엄마");
    jdbc.update(
        """
        INSERT INTO ride_assignments (space_id, event_id, participant_id, ride_id, updated_by,
                                      updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        fx.spaceId,
        fx.eventId,
        participantId,
        fx.rideId,
        fx.ownerId,
        now);
    jdbc.update(
        """
        INSERT INTO ride_assignment_logs (id, space_id, event_id, participant_id, to_ride_id, cause,
                                          actor_user_id, created_at)
        VALUES (?, ?, ?, ?, ?, 'MOVE', ?, ?)
        """,
        UUID.randomUUID(),
        fx.spaceId,
        fx.eventId,
        participantId,
        fx.rideId,
        fx.ownerId,
        now);
    jdbc.update(
        """
        INSERT INTO ride_publications (id, space_id, event_id, board_version, snapshot,
                                       published_by, published_at)
        VALUES (?, ?, ?, 1, jsonb_build_object('rides', jsonb_build_array(
                  jsonb_build_object('rideId', ?::text, 'memberIds', jsonb_build_array(?::text)))),
                ?, ?)
        """,
        UUID.randomUUID(),
        fx.spaceId,
        fx.eventId,
        fx.rideId.toString(),
        participantId.toString(),
        fx.ownerId,
        now);
    return participantId;
  }

  private Fixture seed(String lifecycle) {
    Fixture fx =
        new Fixture(
            UUID.randomUUID(),
            UUID.randomUUID(),
            user("Owner"),
            UUID.randomUUID(),
            UUID.randomUUID(),
            UUID.randomUUID(),
            UUID.randomUUID(),
            UUID.randomUUID());
    Timestamp now = Timestamp.from(clock.instant());
    jdbc.update("INSERT INTO spaces (id, name) VALUES (?, 'space')", fx.spaceId);
    member(fx.spaceId, fx.ownerId, "MEMBER");
    jdbc.update(
        """
        INSERT INTO events (id, space_id, name, lifecycle_status, lifecycle_version)
        VALUES (?, ?, ?, ?, 0)
        """,
        fx.eventId,
        fx.spaceId,
        EVENT_NAME,
        lifecycle);
    operator(fx, fx.ownerId, "OWNER");
    jdbc.update(
        "INSERT INTO forms (id, space_id, event_id) VALUES (?, ?, ?)",
        fx.formId,
        fx.spaceId,
        fx.eventId);
    jdbc.update(
        """
        INSERT INTO fields (id, space_id, event_id, form_id, kind, system_key, label, position,
                            answer_type, required)
        VALUES (?, ?, ?, ?, 'SYSTEM', 'NAME', '이름', 0, 'SHORT_TEXT', true)
        """,
        fx.fieldId,
        fx.spaceId,
        fx.eventId,
        fx.formId);
    jdbc.update(
        """
        INSERT INTO groups (id, space_id, event_id, name, sort_order, version, created_by,
                            created_at, updated_at)
        VALUES (?, ?, ?, '1조', 0, 0, ?, ?, ?)
        """,
        fx.groupId,
        fx.spaceId,
        fx.eventId,
        fx.ownerId,
        now,
        now);
    jdbc.update(
        """
        INSERT INTO rooms (id, space_id, event_id, name, sort_order, version, created_by,
                           created_at, updated_at)
        VALUES (?, ?, ?, '101호', 0, 0, ?, ?, ?)
        """,
        fx.roomId,
        fx.spaceId,
        fx.eventId,
        fx.ownerId,
        now,
        now);
    jdbc.update(
        "INSERT INTO tasks (id, space_id, event_id, title, status) VALUES (?, ?, ?, 'task',"
            + " 'TODO')",
        UUID.randomUUID(),
        fx.spaceId,
        fx.eventId);
    jdbc.update(
        """
        INSERT INTO event_surveys (event_id, space_id, status, questions, version, opened_at,
                                   updated_by, updated_at)
        VALUES (?, ?, 'OPEN', '[]'::jsonb, 1, ?, ?, ?)
        """,
        fx.eventId,
        fx.spaceId,
        now,
        fx.ownerId,
        now);
    jdbc.update(
        "INSERT INTO ride_boards (space_id, event_id, version, updated_at) VALUES (?, ?, 1, ?)",
        fx.spaceId,
        fx.eventId,
        now);
    jdbc.update(
        """
        INSERT INTO rides (id, space_id, event_id, name, sort_order, version, created_by,
                           created_at, updated_at)
        VALUES (?, ?, ?, '1호차', 0, 0, ?, ?, ?)
        """,
        fx.rideId,
        fx.spaceId,
        fx.eventId,
        fx.ownerId,
        now,
        now);
    return fx;
  }

  private void operator(Fixture fx, UUID userId, String role) {
    jdbc.update(
        "INSERT INTO event_users (space_id, event_id, user_id, role) VALUES (?, ?, ?, ?)",
        fx.spaceId,
        fx.eventId,
        userId,
        role);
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

  private int rows(String table, Fixture fx) {
    return jdbc.queryForObject(
        "SELECT count(*) FROM " + table + " WHERE event_id = ?", Integer.class, fx.eventId);
  }

  private void problem(MockHttpServletRequestBuilder request, int httpStatus, String code)
      throws Exception {
    mvc.perform(request)
        .andExpect(status().is(httpStatus))
        .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
        .andExpect(jsonPath("$.code").value(code));
  }

  private static String body(String eventName) {
    return "{\"eventName\":\"" + eventName + "\"}";
  }

  private static String path(Fixture fx) {
    return "/api/v1/operator/events/" + fx.eventId + "/privacy-cleanup";
  }

  private static MockHttpServletRequestBuilder write(
      MockHttpServletRequestBuilder request, Cookie session) {
    return request
        .cookie(session, new Cookie(CSRF_COOKIE, CSRF))
        .header(CSRF_HEADER, CSRF)
        .contentType(MediaType.APPLICATION_JSON);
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

  private record Fixture(
      UUID spaceId,
      UUID eventId,
      UUID ownerId,
      UUID formId,
      UUID fieldId,
      UUID groupId,
      UUID roomId,
      UUID rideId) {}
}
