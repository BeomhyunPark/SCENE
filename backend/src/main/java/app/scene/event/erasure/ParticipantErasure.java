package app.scene.event.erasure;

import app.scene.common.audit.AuditActions;
import app.scene.common.audit.AuditLogRepository;
import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.event.erasure.mapper.ParticipantErasureMapper;
import app.scene.event.participant.ParticipantSecrets;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

/**
 * Deletes one participant of one event (#1394), the rows 개인정보 삭제 (DEC-113) deletes for a whole
 * event but only theirs, and their cells in the roster sheet. Published group, room and ride
 * snapshots hold ids only, so they stay; the person drops out of them because the id names no one.
 * The event, its counts of other people and the audit trail stay. It cannot be undone.
 */
@Service
public class ParticipantErasure {

  /**
   * Deleted in this order, children before parents. See {@link ParticipantErasureMapper#delete}.
   */
  static final List<Step> STEPS =
      List.of(
          Step.byApplication("answers"),
          Step.byApplication("application_operations"),
          Step.byApplication("application_status_logs"),
          Step.of("application_status_logs", "participant_id"),
          Step.of("application_seen_revisions", "participant_id"),
          // Operator notifications name the person and point at their application.
          Step.byApplication("notifications"),
          Step.of("notifications", "recipient_participant_id"),
          Step.of("applications", "participant_id"),
          Step.of("privacy_logs", "subject_participant_id"),
          Step.of("privacy_logs", "actor_participant_id"),
          Step.of("checkin_logs", "participant_id"),
          Step.of("checkins", "participant_id"),
          Step.of("departure_logs", "participant_id"),
          Step.of("departures", "participant_id"),
          Step.of("group_assignment_logs", "participant_id"),
          Step.of("group_assignments", "participant_id"),
          Step.of("group_separations", "participant_a"),
          Step.of("group_separations", "participant_b"),
          Step.of("group_togethers", "participant_a"),
          Step.of("group_togethers", "participant_b"),
          Step.of("room_assignment_logs", "participant_id"),
          Step.of("room_assignments", "participant_id"),
          Step.of("ride_assignment_logs", "participant_id"),
          Step.of("ride_assignments", "participant_id"),
          Step.of("event_fee_payments", "participant_id"),
          Step.of("event_survey_responses", "participant_id"),
          Step.of("participant_push_subscriptions", "participant_id"),
          Step.of("participant_sessions", "participant_id"),
          Step.of("participant_access", "participant_id"),
          Step.of("participants", "id"));

  /** Each step as {@code table.column}, or {@code table.application}, for the schema check. */
  public static List<String> clearedColumns() {
    return STEPS.stream()
        .map(step -> step.table() + "." + (step.application() ? "application" : step.column()))
        .toList();
  }

  /**
   * One delete. {@code application} true: rows whose {@code application_id} (or, for notifications,
   * whose {@code APPLICATION} target) is one of the person's applications.
   */
  record Step(String table, String column, boolean application) {
    static Step of(String table, String column) {
      return new Step(table, column, false);
    }

    static Step byApplication(String table) {
      return new Step(table, null, true);
    }
  }

  /** One person in one event. {@code name} is as stored: mask it before it leaves the server. */
  public record Found(
      UUID participantId,
      String name,
      String spaceName,
      String eventName,
      LocalDate startDate,
      LocalDate endDate,
      Instant appliedAt) {}

  private final ParticipantErasureMapper mapper;
  private final AuditLogRepository auditLogs;
  private final JsonMapper json;
  private final Clock clock;

  public ParticipantErasure(
      ParticipantErasureMapper mapper, AuditLogRepository auditLogs, JsonMapper json, Clock clock) {
    this.mapper = mapper;
    this.auditLogs = auditLogs;
    this.json = json;
    this.clock = clock;
  }

  /**
   * Everyone who applied or was added with this phone, in every event. A Korean number written as
   * +82 10… finds the same people as 010…. Fewer than nine digits finds no one.
   */
  @Transactional(readOnly = true)
  public List<Found> findByPhone(String phone) {
    String digits = ParticipantSecrets.digits(phone);
    if (digits.length() < 9) {
      return List.of();
    }
    Set<String> keys = new LinkedHashSet<>();
    keys.add(ParticipantSecrets.phoneKey(digits));
    if (digits.startsWith("82") && digits.length() >= 11) {
      keys.add(ParticipantSecrets.phoneKey("0" + digits.substring(2)));
    }
    return mapper.findByPhoneKeys(List.copyOf(keys));
  }

  /**
   * Deletes the participant. {@code RESOURCE_NOT_FOUND} when there is none. Returns rows deleted.
   */
  @Transactional
  public int delete(UUID participantId, UUID actorUserId) {
    ParticipantErasureMapper.Location at = mapper.lock(participantId);
    if (at == null) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    int sheets = mapper.dropSheetCells(at.spaceId(), at.eventId(), "p:" + participantId + "|");
    int rows = 0;
    for (Step step : STEPS) {
      rows +=
          mapper.delete(
              step.table(),
              step.column(),
              step.application(),
              at.spaceId(),
              at.eventId(),
              participantId);
    }
    Map<String, Object> detail = new LinkedHashMap<>();
    detail.put("participantId", participantId);
    detail.put("rows", rows);
    detail.put("sheetCells", sheets > 0);
    auditLogs.save(
        at.spaceId(),
        at.eventId(),
        actorUserId,
        AuditActions.PARTICIPANT_DELETED,
        json.writeValueAsString(detail),
        clock.instant());
    return rows;
  }
}
