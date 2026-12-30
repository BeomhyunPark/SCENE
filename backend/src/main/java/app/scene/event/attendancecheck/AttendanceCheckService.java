package app.scene.event.attendancecheck;

import app.scene.common.audit.AuditActions;
import app.scene.common.audit.AuditLogRepository;
import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.permission.Permission;
import app.scene.common.permission.PermissionEvaluator;
import app.scene.event.attendancecheck.mapper.AttendanceCheckMapper;
import app.scene.event.feed.FeedArea;
import app.scene.event.feed.ParticipantFeedVersions;
import app.scene.event.form.RegistrationWindow;
import app.scene.event.lifecycle.EventAccessGate;
import app.scene.event.lifecycle.EventLocation;
import app.scene.event.lifecycle.EventProfile;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.notification.NotificationDraft;
import app.scene.event.notification.Notifications;
import app.scene.event.participant.ParticipantSelf;
import app.scene.space.EventUserPermissionRepository;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;

/**
 * 참석 확인 (DEC-180, api.md "참석 확인"): before the event an operator asks every applicant once more
 * whether what they applied with still holds, and the participant presses 변경 없음 or 변경 있음. The
 * operator reads with {@code PARTICIPANT_READ} and starts, moves the last day or reminds with
 * {@code PARTICIPANT_WRITE}. Starting and reminding put {@code ATTENDANCE_CHECK} in the inbox (and
 * a push); a reminder goes only to people with no answer. Who is asked and what counts as an edit
 * is decided by {@link AttendanceCheckMapper#findStates} alone.
 */
@Service
public class AttendanceCheckService {

  public static final String KIND = "ATTENDANCE_CHECK";
  static final String TITLE = "신청한 내용에 변경이 있나요?";

  private static final String WEEKDAYS = "월화수목금토일";

  private final EventAccessGate gate;
  private final EventRepository events;
  private final EventUserPermissionRepository permissions;
  private final AttendanceCheckMapper checks;
  private final Notifications notifications;
  private final ParticipantFeedVersions feedVersions;
  private final AuditLogRepository auditLogs;
  private final Clock clock;

  public AttendanceCheckService(
      EventAccessGate gate,
      EventRepository events,
      EventUserPermissionRepository permissions,
      AttendanceCheckMapper checks,
      Notifications notifications,
      ParticipantFeedVersions feedVersions,
      AuditLogRepository auditLogs,
      Clock clock) {
    this.gate = gate;
    this.events = events;
    this.permissions = permissions;
    this.checks = checks;
    this.notifications = notifications;
    this.feedVersions = feedVersions;
    this.auditLogs = auditLogs;
    this.clock = clock;
  }

  /** {@code closesOn} is null and {@code states} empty before the check starts. */
  public record View(LocalDate closesOn, Map<UUID, CheckState> states) {}

  /** Both null when this person is not being asked now. */
  public record Own(LocalDate closesOn, CheckState state) {
    static final Own NOT_ASKED = new Own(null, null);
  }

  // ---- Operator ----

  @Transactional(readOnly = true)
  public View read(UUID actorId, UUID eventId) {
    EventLocation location = open(actorId, eventId, Permission.PARTICIPANT_READ);
    return view(location.spaceId(), eventId);
  }

  /** Whether the check has started, for "다음 할 일". */
  public boolean started(UUID spaceId, UUID eventId) {
    return checks.find(spaceId, eventId) != null;
  }

  /**
   * Starts the check with {@code closesOn} as its last day and tells everyone asked, or, once
   * started, only moves the last day. {@code closesOn} is from today to the day before the event.
   */
  @Transactional
  public View save(UUID actorId, UUID eventId, JsonNode body) {
    EventLocation location = open(actorId, eventId, Permission.PARTICIPANT_WRITE);
    UUID spaceId = location.spaceId();
    LocalDate closesOn = closesOn(body);
    Instant now = lockOpenEvent(location);
    LocalDate start = events.findProfile(eventId).map(EventProfile::startDate).orElse(null);
    if (closesOn.isBefore(LocalDate.ofInstant(now, location.zone()))
        || start == null
        || !closesOn.isBefore(start)) {
      throw invalid("closesOn");
    }
    CheckRow stored = checks.find(spaceId, eventId);
    if (stored != null && stored.closesOn().equals(closesOn)) {
      return view(spaceId, eventId);
    }
    if (stored == null) {
      checks.insert(spaceId, eventId, closesOn, actorId, now);
      tell(spaceId, eventId, null, closesOn);
    } else {
      checks.updateClosesOn(spaceId, eventId, closesOn, actorId, now);
    }
    feedVersions.bump(spaceId, eventId, FeedArea.HOME);
    auditLogs.save(
        spaceId,
        eventId,
        actorId,
        stored == null
            ? AuditActions.ATTENDANCE_CHECK_STARTED
            : AuditActions.ATTENDANCE_CHECK_CLOSES_ON_CHANGED,
        "{\"closesOn\":\"" + closesOn + "\"}",
        now);
    return view(spaceId, eventId);
  }

  /** Tells the people with no answer again. */
  @Transactional
  public void remind(UUID actorId, UUID eventId) {
    EventLocation location = open(actorId, eventId, Permission.PARTICIPANT_WRITE);
    UUID spaceId = location.spaceId();
    Instant now = lockOpenEvent(location);
    CheckRow check = checks.find(spaceId, eventId);
    if (check == null) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    if (!AttendanceCheckWindow.open(check, location, now)) {
      throw new SceneException(ErrorCode.EDITS_CLOSED);
    }
    int told = tell(spaceId, eventId, CheckState.NONE, check.closesOn());
    auditLogs.save(
        spaceId,
        eventId,
        actorId,
        AuditActions.ATTENDANCE_CHECK_REMINDED,
        "{\"count\":" + told + "}",
        now);
  }

  // ---- Participant ----

  @Transactional(readOnly = true)
  public Own own(ParticipantSelf self) {
    CheckRow check = checks.find(self.spaceId(), self.eventId());
    if (!AttendanceCheckWindow.open(check, location(self), clock.instant())) {
      return Own.NOT_ASKED;
    }
    return checks.findStates(self.spaceId(), self.eventId(), self.participantId()).stream()
        .findFirst()
        .map(row -> new Own(check.closesOn(), row.state()))
        .orElse(Own.NOT_ASKED);
  }

  /** 변경 없음 ({@code changed} false) or 변경 있음 (true). The last press counts. */
  @Transactional
  public Own answer(ParticipantSelf self, JsonNode body) {
    JsonNode changed = body == null || !body.isObject() ? null : body.get("changed");
    if (changed == null || !changed.isBoolean()) {
      throw invalid("changed");
    }
    if (own(self).state() == null) {
      throw new SceneException(ErrorCode.EDITS_CLOSED);
    }
    checks.answer(self.spaceId(), self.eventId(), self.participantId(), changed.asBoolean(), now());
    return own(self);
  }

  // ---- helpers ----

  private View view(UUID spaceId, UUID eventId) {
    CheckRow check = checks.find(spaceId, eventId);
    Map<UUID, CheckState> states = new LinkedHashMap<>();
    for (StateRow row : checks.findStates(spaceId, eventId, null)) {
      states.put(row.participantId(), row.state());
    }
    return new View(check == null ? null : check.closesOn(), states);
  }

  /** Tells the asked people in {@code only} (null: everyone asked). Returns how many. */
  private int tell(UUID spaceId, UUID eventId, CheckState only, LocalDate closesOn) {
    List<UUID> ids =
        checks.findStates(spaceId, eventId, null).stream()
            .filter(row -> only == null || row.state() == only)
            .map(StateRow::participantId)
            .toList();
    notifications.toParticipants(
        spaceId,
        eventId,
        ids,
        new NotificationDraft(KIND, "EVENT", eventId, TITLE, until(closesOn), true));
    return ids.size();
  }

  /** "2월 21일(일)까지 확인해 주세요." */
  static String until(LocalDate day) {
    return "%d월 %d일(%s)까지 확인해 주세요."
        .formatted(
            day.getMonthValue(),
            day.getDayOfMonth(),
            WEEKDAYS.charAt(day.getDayOfWeek().getValue() - 1));
  }

  /** Locks the event row, so two operators starting at once tell people once. */
  private Instant lockOpenEvent(EventLocation location) {
    String status = events.getForUpdate(location.spaceId(), location.id()).lifecycleStatus();
    if ("ARCHIVED".equals(status)) {
      throw new SceneException(ErrorCode.EVENT_ARCHIVED);
    }
    if (RegistrationWindow.ended(status)) {
      throw new SceneException(ErrorCode.EDITS_CLOSED);
    }
    return now();
  }

  private EventLocation location(ParticipantSelf self) {
    return events
        .findLocation(self.eventId())
        .orElseThrow(() -> new SceneException(ErrorCode.RESOURCE_NOT_FOUND));
  }

  private EventLocation open(UUID actorId, UUID eventId, Permission permission) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (opened.eventRole() == null) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    EventLocation location = opened.location();
    String effect =
        permissions
            .findEffect(location.spaceId(), location.id(), actorId, permission.name())
            .orElse(null);
    if (!PermissionEvaluator.allows(
        permission, opened.eventRole(), opened.authorityEnded(), effect)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    return location;
  }

  private Instant now() {
    return clock.instant().truncatedTo(ChronoUnit.MICROS);
  }

  private static LocalDate closesOn(JsonNode body) {
    JsonNode node = body == null || !body.isObject() ? null : body.get("closesOn");
    if (node == null || !node.isString()) {
      throw invalid("closesOn");
    }
    try {
      return LocalDate.parse(node.asString());
    } catch (DateTimeParseException exception) {
      throw invalid("closesOn");
    }
  }

  private static SceneException invalid(String field) {
    return new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", field));
  }
}
