package app.scene.event.application;

import app.scene.common.audit.AuditActions;
import app.scene.common.audit.AuditLogRepository;
import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.permission.Permission;
import app.scene.common.permission.PermissionEvaluator;
import app.scene.event.attendancecheck.AttendanceCheckWindow;
import app.scene.event.capacity.CapacityService;
import app.scene.event.checkin.CheckInRepository;
import app.scene.event.checkin.WithdrawnCheckIns;
import app.scene.event.form.FormRepository;
import app.scene.event.form.FormRow;
import app.scene.event.group.GroupService;
import app.scene.event.group.separation.GroupSeparationService;
import app.scene.event.lifecycle.EventAccessGate;
import app.scene.event.lifecycle.EventLocation;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.lifecycle.EventRow;
import app.scene.event.participant.ParticipantRepository;
import app.scene.event.participant.ParticipantSelf;
import app.scene.event.participant.ParticipantSessionRepository;
import app.scene.event.ride.RideService;
import app.scene.event.room.RoomService;
import app.scene.event.schedule.ScheduleChoiceStore;
import app.scene.space.EventUserPermissionRepository;
import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;

/**
 * Operator withdraw and restore of an application (DEC-084, #338), and the participant's own
 * withdraw ({@link #withdrawOwn}, DEC-084 Follow-up 2026-12-08, #817) through the same side
 * effects. The operator paths need effective {@code PARTICIPANT_WRITE}. The order is 404 (event,
 * application) → 403 → 400 → 409 event state ({@code EVENT_ENDED}, {@code EVENT_ARCHIVED}) → 409
 * application state.
 *
 * <p>A withdraw flips the participant's current {@code SUBMITTED} row to {@code WITHDRAWN} and, in
 * the same transaction, removes the working-copy group assignment and room assignment with a {@code
 * WITHDRAWN} history row each (DEC-072 §5, api.md "숙소"), ends every session of the participant,
 * optionally makes the six-digit number unusable ({@code blockReapply}), stores the history row
 * with the optional reason, and writes {@code APPLICATION_WITHDRAWN} without the reason. An
 * operator withdraw also cancels the arrival check-in ({@link WithdrawnCheckIns}, #915). Every
 * reader that keeps to {@code SUBMITTED} drops the person at once. A restore flips the same row
 * back; the group, the room and the check-in do not come back and the previous group is returned as
 * a reference (DEC-044).
 *
 * <p>The path's application id is the expected value: a row already in the target state answers
 * {@code ALREADY_…} with no new rows, and a row the participant has since replaced ({@code
 * SUPERSEDED}) is {@code CONCURRENT_MODIFICATION} with the current id, status and revision.
 */
@Service
public class ApplicationWithdrawalService {

  /** Provisional limit, the same as a check-in cancel reason. */
  public static final int REASON_MAX = 200;

  private static final String SUBMITTED = ApplicationStatusChanges.SUBMITTED;
  private static final String WITHDRAWN = ApplicationStatusChanges.WITHDRAWN;
  private static final String WAITING = CapacityService.WAITING;
  private static final String CHECKED_IN = "CHECKED_IN";

  private final EventAccessGate gate;
  private final EventRepository events;
  private final ApplicationRepository applications;
  private final ApplicationRevisions revisions;
  private final FormRepository forms;
  private final CheckInRepository checkIns;
  private final WithdrawnCheckIns withdrawnCheckIns;
  private final ApplicationStatusChanges statuses;
  private final GroupService groups;
  private final GroupSeparationService separations;
  private final RoomService rooms;
  private final RideService rides;
  private final ScheduleChoiceStore scheduleChoices;
  private final ParticipantRepository participants;
  private final ParticipantSessionRepository sessions;
  private final EventUserPermissionRepository permissions;
  private final AuditLogRepository auditLogs;
  private final AttendanceCheckWindow checkWindow;
  private final Clock clock;
  private final CapacityService capacity;

  public ApplicationWithdrawalService(
      EventAccessGate gate,
      EventRepository events,
      ApplicationRepository applications,
      ApplicationRevisions revisions,
      FormRepository forms,
      CheckInRepository checkIns,
      WithdrawnCheckIns withdrawnCheckIns,
      ApplicationStatusChanges statuses,
      GroupService groups,
      GroupSeparationService separations,
      RoomService rooms,
      RideService rides,
      ScheduleChoiceStore scheduleChoices,
      ParticipantRepository participants,
      ParticipantSessionRepository sessions,
      EventUserPermissionRepository permissions,
      AuditLogRepository auditLogs,
      AttendanceCheckWindow checkWindow,
      Clock clock,
      CapacityService capacity) {
    this.gate = gate;
    this.events = events;
    this.applications = applications;
    this.revisions = revisions;
    this.forms = forms;
    this.checkIns = checkIns;
    this.withdrawnCheckIns = withdrawnCheckIns;
    this.statuses = statuses;
    this.groups = groups;
    this.separations = separations;
    this.rooms = rooms;
    this.rides = rides;
    this.scheduleChoices = scheduleChoices;
    this.participants = participants;
    this.sessions = sessions;
    this.permissions = permissions;
    this.auditLogs = auditLogs;
    this.checkWindow = checkWindow;
    this.clock = clock;
    this.capacity = capacity;
  }

  /** The group a withdraw removed. */
  public record RemovedGroup(UUID groupId, String name, boolean leader) {}

  /**
   * {@code result} is {@code WITHDRAWN} or {@code ALREADY_WITHDRAWN}. {@code removedGroup} is the
   * assignment this request removed, null when there was none or nothing was done. {@code
   * checkedInAt} is the arrival check-in this request cancelled with the withdraw (#915), null when
   * there was none or nothing was done.
   */
  public record WithdrawResult(
      String result,
      UUID applicationId,
      UUID participantId,
      ApplicationWithdrawal withdrawal,
      RemovedGroup removedGroup,
      Instant checkedInAt) {}

  /**
   * {@code result} is {@code RESTORED} or {@code ALREADY_SUBMITTED}. {@code previousGroup} is the
   * group of the last withdraw when it still exists; it is not restored. {@code reapplyBlocked}
   * tells that the number was made unusable, so the person needs a number reset to sign in. {@code
   * checkedInAt} is a check-in still in place, which an operator withdraw no longer leaves (#915),
   * so it is null; the check-in is not restored.
   */
  public record RestoreResult(
      String result,
      UUID applicationId,
      UUID participantId,
      WithdrawnRow.PreviousGroup previousGroup,
      boolean reapplyBlocked,
      Instant checkedInAt) {}

  @Transactional
  public WithdrawResult withdraw(UUID actorId, UUID eventId, UUID applicationId, JsonNode body) {
    UUID spaceId = open(actorId, eventId, applicationId);
    String reason = optionalReason(body);
    boolean blockReapply = optionalFlag(body, "blockReapply");
    lockWritable(spaceId, eventId);
    ApplicationRevisionRow target = revisions.find(spaceId, eventId, applicationId);
    ApplicationRevisionRow latest = revisions.lockLatest(spaceId, eventId, target.participantId());
    UUID participantId = target.participantId();
    if (WITHDRAWN.equals(target.status()) && latest.applicationId().equals(applicationId)) {
      WithdrawnRow row = statuses.withdrawn(spaceId, eventId, applicationId).orElseThrow();
      return new WithdrawResult(
          "ALREADY_WITHDRAWN", applicationId, participantId, row.withdrawal(), null, null);
    }
    if (!current(target.status())) {
      throw stale(latest);
    }
    Instant now = now();
    Optional<GroupService.RemovedAssignment> removed =
        apply(
            new ApplicationStatusChanged(
                spaceId,
                eventId,
                participantId,
                applicationId,
                ApplicationStatusChanged.WITHDRAWN,
                ApplicationStatusChanged.BY_OPERATOR,
                actorId,
                now),
            reason,
            blockReapply,
            target.status());
    Optional<Instant> cancelledCheckIn =
        withdrawnCheckIns.cancel(spaceId, eventId, participantId, actorId, now);
    auditLogs.save(
        spaceId,
        eventId,
        actorId,
        AuditActions.APPLICATION_WITHDRAWN,
        "{\"applicationId\":\""
            + applicationId
            + "\",\"participantId\":\""
            + participantId
            + "\",\"groupRemoved\":"
            + removed.isPresent()
            + ",\"reasonGiven\":"
            + (reason != null)
            + ",\"blockReapply\":"
            + blockReapply
            + "}",
        now);
    WithdrawnRow row = statuses.withdrawn(spaceId, eventId, applicationId).orElseThrow();
    return new WithdrawResult(
        "WITHDRAWN",
        applicationId,
        participantId,
        row.withdrawal(),
        removed
            .map(group -> new RemovedGroup(group.groupId(), group.groupName(), group.leader()))
            .orElse(null),
        cancelledCheckIn.orElse(null));
  }

  /**
   * The signed-in participant withdraws their own current application (DEC-084 Follow-up
   * 2026-12-08, #817). Open only while edits are open ({@link AttendanceCheckWindow#editsOpen}: the
   * event is {@code ACTIVE}, before its end date, the form accepts edits), else {@code
   * EDITS_CLOSED}; refused with {@code INVALID_STATE_TRANSITION} ({@code reason: CHECKED_IN}) after
   * the arrival check-in. The order is 400 → 409 edits → 409 check-in. The side effects are the
   * operator withdraw's ({@link #apply}) with the participant as the actor and no operator; there
   * is no "block reapply" and no audit row. Every session of the participant ends, this one
   * included.
   */
  @Transactional
  public void withdrawOwn(ParticipantSelf self, JsonNode body) {
    String reason = optionalReason(body);
    UUID spaceId = self.spaceId();
    UUID eventId = self.eventId();
    UUID participantId = self.participantId();
    events.getForUpdate(spaceId, eventId);
    EventLocation location =
        events
            .findLocation(eventId)
            .orElseThrow(() -> new SceneException(ErrorCode.RESOURCE_NOT_FOUND));
    ApplicationRevisionRow latest = revisions.lockLatest(spaceId, eventId, participantId);
    if (latest == null || !current(latest.status())) {
      // Withdrawn meanwhile: the session is gone with it.
      throw new SceneException(ErrorCode.AUTHENTICATION_REQUIRED);
    }
    boolean acceptingEdits =
        forms.find(spaceId, eventId, latest.formId()).map(FormRow::acceptingEdits).orElse(false);
    Instant now = now();
    if (!checkWindow.editsOpen(location, acceptingEdits, now)) {
      throw new SceneException(ErrorCode.EDITS_CLOSED);
    }
    if (checkedIn(spaceId, eventId, participantId)) {
      throw new SceneException(ErrorCode.INVALID_STATE_TRANSITION, Map.of("reason", CHECKED_IN));
    }
    apply(
        new ApplicationStatusChanged(
            spaceId,
            eventId,
            participantId,
            latest.applicationId(),
            ApplicationStatusChanged.WITHDRAWN,
            ApplicationStatusChanged.BY_PARTICIPANT,
            null,
            now),
        reason,
        false,
        latest.status());
  }

  /** The person's current row: seated, or waiting for a seat (DEC-158). */
  private static boolean current(String status) {
    return SUBMITTED.equals(status) || WAITING.equals(status);
  }

  /** True when the participant's arrival check-in is in place (DEC-071). */
  public boolean checkedIn(UUID spaceId, UUID eventId, UUID participantId) {
    return checkIns
        .findByParticipant(spaceId, eventId, participantId)
        .map(checkIn -> CHECKED_IN.equals(checkIn.status()))
        .orElse(false);
  }

  /**
   * The side effects of a withdraw, the same for an operator and the participant (DEC-084 §4, §10):
   * the status flip, the group, room and vehicle assignments with a {@code WITHDRAWN} history row
   * each, the person's pairs kept apart in groups (DEC-125) and 선택 특강 (DEC-189, no history), every
   * session of the participant, the optional unusable number, and the history row with the event.
   * The caller holds the event lock and the participant lock, and has checked the row is {@code
   * SUBMITTED} or {@code WAITING} ({@code from}). Returns the removed group assignment.
   */
  private Optional<GroupService.RemovedAssignment> apply(
      ApplicationStatusChanged change, String reason, boolean blockReapply, String from) {
    UUID spaceId = change.spaceId();
    UUID eventId = change.eventId();
    UUID participantId = change.participantId();
    Instant now = change.at();
    if (!statuses.setStatus(spaceId, eventId, change.applicationId(), from, WITHDRAWN)) {
      throw stale(revisions.findLatest(spaceId, eventId, participantId));
    }
    Optional<GroupService.RemovedAssignment> removed =
        groups.removeWithdrawn(spaceId, eventId, participantId, change.actorUserId(), now);
    separations.removeWithdrawn(spaceId, eventId, participantId);
    rooms.removeWithdrawn(spaceId, eventId, participantId, change.actorUserId(), now);
    rides.removeWithdrawn(spaceId, eventId, participantId, change.actorUserId(), now);
    scheduleChoices.removeWithdrawn(spaceId, eventId, participantId);
    sessions.deleteByParticipant(spaceId, eventId, participantId, null);
    if (blockReapply) {
      // DEC-121 §7: no Kakao link and no birth date, so nobody comes back as this participant.
      participants.updateSignIn(spaceId, eventId, participantId, null, now);
    }
    statuses.record(change, reason, blockReapply);
    if (WAITING.equals(from)) {
      capacity.clearRank(spaceId, eventId, participantId);
    } else {
      // DEC-158: a seat came free; the next in line takes it when seats go out by themselves.
      capacity.fill(spaceId, eventId);
    }
    return removed;
  }

  @Transactional
  public RestoreResult restore(UUID actorId, UUID eventId, UUID applicationId) {
    UUID spaceId = open(actorId, eventId, applicationId);
    lockWritable(spaceId, eventId);
    ApplicationRevisionRow target = revisions.find(spaceId, eventId, applicationId);
    UUID participantId = target.participantId();
    ApplicationRevisionRow latest = revisions.lockLatest(spaceId, eventId, participantId);
    if (SUBMITTED.equals(target.status())) {
      return new RestoreResult(
          "ALREADY_SUBMITTED", applicationId, participantId, null, false, null);
    }
    if (!WITHDRAWN.equals(target.status()) || !latest.applicationId().equals(applicationId)) {
      throw stale(latest);
    }
    WithdrawnRow before = statuses.withdrawn(spaceId, eventId, applicationId).orElseThrow();
    Instant now = now();
    try {
      if (!statuses.setStatus(spaceId, eventId, applicationId, WITHDRAWN, SUBMITTED)) {
        throw stale(revisions.findLatest(spaceId, eventId, participantId));
      }
    } catch (DuplicateKeyException exception) {
      throw new SceneException(ErrorCode.CONFLICT);
    }
    statuses.record(
        new ApplicationStatusChanged(
            spaceId,
            eventId,
            participantId,
            applicationId,
            ApplicationStatusChanged.RESTORED,
            ApplicationStatusChanged.BY_OPERATOR,
            actorId,
            now),
        null,
        false);
    auditLogs.save(
        spaceId,
        eventId,
        actorId,
        AuditActions.APPLICATION_RESTORED,
        "{\"applicationId\":\"" + applicationId + "\",\"participantId\":\"" + participantId + "\"}",
        now);
    return new RestoreResult(
        "RESTORED",
        applicationId,
        participantId,
        before.previousGroup(),
        before.reapplyBlocked(),
        before.checkedInAt());
  }

  /** 404 → 403. Returns the space id. */
  private UUID open(UUID actorId, UUID eventId, UUID applicationId) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    UUID spaceId = opened.location().spaceId();
    if (applications.find(spaceId, eventId, applicationId).isEmpty()) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    if (!allows(opened, actorId)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    return spaceId;
  }

  /** Holds the event row lock, the same lock as group writes. DRAFT and ACTIVE only. */
  private void lockWritable(UUID spaceId, UUID eventId) {
    EventRow event = events.getForUpdate(spaceId, eventId);
    switch (event.lifecycleStatus()) {
      case "DRAFT", "ACTIVE" -> {}
      case "ENDED" -> throw new SceneException(ErrorCode.EVENT_ENDED);
      case "ARCHIVED" -> throw new SceneException(ErrorCode.EVENT_ARCHIVED);
      default ->
          throw new SceneException(
              ErrorCode.INVALID_STATE_TRANSITION, Map.of("eventStatus", event.lifecycleStatus()));
    }
  }

  private static SceneException stale(ApplicationRevisionRow latest) {
    Map<String, Object> details = new LinkedHashMap<>();
    details.put("applicationId", latest.applicationId().toString());
    details.put("status", latest.status());
    details.put("revision", latest.revision());
    return new SceneException(ErrorCode.CONCURRENT_MODIFICATION, details);
  }

  private boolean allows(EventAccessGate.Opened opened, UUID actorId) {
    if (opened.eventRole() == null) {
      return false;
    }
    EventLocation location = opened.location();
    String effect =
        permissions
            .findEffect(
                location.spaceId(), location.id(), actorId, Permission.PARTICIPANT_WRITE.name())
            .orElse(null);
    return PermissionEvaluator.allows(
        Permission.PARTICIPANT_WRITE, opened.eventRole(), opened.authorityEnded(), effect);
  }

  /** Optional, trimmed, null when blank, at most {@link #REASON_MAX} characters. */
  private static String optionalReason(JsonNode body) {
    if (body != null && !body.isNull() && !body.isObject()) {
      throw invalid("reason");
    }
    JsonNode node = body == null || body.isNull() ? null : body.get("reason");
    if (node == null || node.isNull()) {
      return null;
    }
    if (!node.isString()) {
      throw invalid("reason");
    }
    String reason = node.asString().strip();
    if (reason.isEmpty()) {
      return null;
    }
    if (reason.codePointCount(0, reason.length()) > REASON_MAX) {
      throw invalid("reason");
    }
    return reason;
  }

  private static boolean optionalFlag(JsonNode body, String name) {
    JsonNode node = body == null || !body.isObject() ? null : body.get(name);
    if (node == null || node.isNull()) {
      return false;
    }
    if (!node.isBoolean()) {
      throw invalid(name);
    }
    return node.asBoolean();
  }

  /** A value nobody knows; its hash replaces the number so the person cannot apply again. */
  private Instant now() {
    return clock.instant().truncatedTo(ChronoUnit.MICROS);
  }

  private static SceneException invalid(String field) {
    return new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", field));
  }
}
