package app.scene.event.erasure;

import app.scene.common.audit.AuditActions;
import app.scene.common.audit.AuditLogRepository;
import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.tenant.SpaceMembership;
import app.scene.event.erasure.mapper.ParticipantErasureMapper;
import app.scene.event.lifecycle.EventAccessGate;
import java.time.Clock;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

/**
 * 참가자 삭제 (#1394): the church's operator deletes one participant of one event, the rows 개인정보 삭제
 * (DEC-113) deletes for a whole event but only theirs, and their cells in the roster sheet.
 * Published group, room and ride snapshots hold ids only, so they stay; the person drops out of
 * them because the id names no one. The event, its counts of other people and the audit trail stay.
 * It cannot be undone.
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
          Step.of("headcount_marks", "participant_id"),
          Step.of("ride_leads", "participant_id"),
          Step.of("ride_assignment_logs", "participant_id"),
          Step.of("ride_assignments", "participant_id"),
          // Their own car and the people in it (DEC-170): a carpool's id is its driver's.
          Step.of("ride_assignments", "ride_id"),
          Step.of("rides", "driver_participant_id"),
          Step.of("schedule_choice_picks", "participant_id"),
          Step.of("event_fee_payments", "participant_id"),
          Step.of("event_survey_responses", "participant_id"),
          // AI에게 묻기 (DEC-193): every turn of any operator that names or shows the person.
          Step.of("event_ask_turns", "participant_ids"),
          // 질문 (DEC-157). 자주 묻는 질문 made from them is operator text without a name and stays.
          Step.of("participant_questions", "participant_id"),
          Step.of("attendance_check_answers", "participant_id"),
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

  private final EventAccessGate gate;
  private final ParticipantErasureMapper mapper;
  private final AuditLogRepository auditLogs;
  private final JsonMapper json;
  private final Clock clock;

  public ParticipantErasure(
      EventAccessGate gate,
      ParticipantErasureMapper mapper,
      AuditLogRepository auditLogs,
      JsonMapper json,
      Clock clock) {
    this.gate = gate;
    this.mapper = mapper;
    this.auditLogs = auditLogs;
    this.json = json;
    this.clock = clock;
  }

  /**
   * Deletes one participant of the event, as the church's operator does on a deletion request. Who
   * may: as 개인정보 삭제 (DEC-113), the event's OWNER whose handover has not ended or an active
   * organization OWNER, on an event in any state. 404 → 403, then 404 when the person is not in
   * this event. Returns rows deleted.
   */
  @Transactional
  public int delete(UUID actorUserId, UUID eventId, UUID participantId) {
    EventAccessGate.Opened opened = gate.open(actorUserId, eventId);
    boolean eventOwner = "OWNER".equals(opened.eventRole()) && !opened.authorityEnded();
    SpaceMembership membership = opened.membership();
    boolean spaceOwner =
        membership.kind() == SpaceMembership.Kind.ACTIVE && "OWNER".equals(membership.role());
    if (!eventOwner && !spaceOwner) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    ParticipantErasureMapper.Location at = mapper.lock(participantId);
    if (at == null
        || !at.eventId().equals(eventId)
        || !at.spaceId().equals(opened.location().spaceId())) {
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
