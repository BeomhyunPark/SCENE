package app.scene.event.dateshift;

import app.scene.common.audit.AuditActions;
import app.scene.common.audit.AuditLogRepository;
import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.permission.Permission;
import app.scene.common.permission.PermissionEvaluator;
import app.scene.event.EventDetail;
import app.scene.event.OperatorEventCommandService;
import app.scene.event.audience.Audience;
import app.scene.event.audience.AudienceType;
import app.scene.event.audience.ParticipantAudience;
import app.scene.event.checkin.CheckInReset;
import app.scene.event.dateshift.mapper.EventDateShiftMapper;
import app.scene.event.feature.EventFeatureRepository;
import app.scene.event.feed.FeedArea;
import app.scene.event.feed.ParticipantFeedVersions;
import app.scene.event.form.FormPreset;
import app.scene.event.form.FormRepository;
import app.scene.event.form.FormRow;
import app.scene.event.form.OperatorFormService;
import app.scene.event.lifecycle.DraftReturn;
import app.scene.event.lifecycle.EventAccessGate;
import app.scene.event.lifecycle.EventDays;
import app.scene.event.lifecycle.EventProfile;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.lifecycle.EventWriteGuard;
import app.scene.event.notification.NotificationDraft;
import app.scene.event.notification.Notifications;
import app.scene.space.EventUserPermissionRepository;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Moves the whole event period to a new start date and keeps its length (#916, DEC-092 Follow-up
 * 2026-12-10), also after applications came in. One transaction: the event period, the form setup
 * and its dated questions, and the current arrival and departure answers move together, or nothing
 * does. The schedule, the meal and worship slots and every day-numbered answer are stored by day
 * and follow on their own; the registration period and task dates stay.
 *
 * <p>Locks: the event row, then the form row for update. Operator writes, check-in and setup saves
 * take the event row; a participant's submit or edit takes the form row for share before reading
 * the questions ({@link FormRepository#lockForShare}).
 */
@Service
public class EventDateShiftService {

  /** {@code SCHEDULE_CHANGED} (DEC-081 §7) is reused: it opens the schedule and is pushed. */
  static final String KIND = "SCHEDULE_CHANGED";

  static final String TARGET_TYPE = "SCHEDULE";

  static final String TITLE = "행사 날짜가 바뀌었어요";

  private static final Set<String> KEYS = Set.of("startDate", "endDate", "confirmCheckInReset");

  private final EventAccessGate gate;
  private final EventUserPermissionRepository permissions;
  private final EventRepository events;
  private final FormRepository forms;
  private final OperatorFormService formService;
  private final EventDateShiftMapper shifts;
  private final CheckInReset checkInReset;
  private final DraftReturn draftReturn;
  private final ParticipantFeedVersions feedVersions;
  private final ParticipantAudience audiences;
  private final Notifications notifications;
  private final AuditLogRepository audit;
  private final JsonMapper json;
  private final EventFeatureRepository features;
  private final Clock clock;

  public EventDateShiftService(
      EventAccessGate gate,
      EventUserPermissionRepository permissions,
      EventRepository events,
      FormRepository forms,
      OperatorFormService formService,
      EventDateShiftMapper shifts,
      CheckInReset checkInReset,
      DraftReturn draftReturn,
      ParticipantFeedVersions feedVersions,
      ParticipantAudience audiences,
      Notifications notifications,
      AuditLogRepository audit,
      JsonMapper json,
      EventFeatureRepository features,
      Clock clock) {
    this.gate = gate;
    this.permissions = permissions;
    this.events = events;
    this.forms = forms;
    this.formService = formService;
    this.shifts = shifts;
    this.checkInReset = checkInReset;
    this.draftReturn = draftReturn;
    this.feedVersions = feedVersions;
    this.audiences = audiences;
    this.notifications = notifications;
    this.audit = audit;
    this.json = json;
    this.features = features;
    this.clock = clock;
  }

  /**
   * {@code {"startDate"}} and an optional {@code endDate} that must keep the day count. Effective
   * {@code EVENT_UPDATE}. DRAFT and ACTIVE only. Refused as {@code EVENT_PERIOD_LOCKED} with a
   * {@code reason} when the event has no period ({@code NO_PERIOD}) or the end date changes the day
   * count ({@code DAYS_CHANGED}). Current check-ins are cancelled with the move ({@link
   * CheckInReset}); while any exists the body needs {@code "confirmCheckInReset": true}, otherwise
   * {@code CONFIRMATION_REQUIRED} with {@code checkedInCount}.
   */
  @Transactional
  public EventDetail shift(UUID actorId, UUID eventId, JsonNode body) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    requireEventUpdate(opened, actorId);
    Parsed parsed = parse(body);
    UUID spaceId = opened.location().spaceId();
    EventWriteGuard.requireDataOpen(events.getForUpdate(spaceId, eventId).lifecycleStatus());
    EventProfile current =
        events
            .findProfile(eventId)
            .orElseThrow(() -> new SceneException(ErrorCode.RESOURCE_NOT_FOUND));
    LocalDate fromStart = current.startDate();
    LocalDate fromEnd = current.endDate();
    if (fromStart == null || fromEnd == null) {
      throw locked("NO_PERIOD");
    }
    long shiftDays = ChronoUnit.DAYS.between(fromStart, parsed.startDate());
    LocalDate start = parsed.startDate();
    LocalDate end = fromEnd.plusDays(shiftDays);
    // #1324: an event on days apart moves every date by the same days, so its gaps stay.
    EventDays days = current.days().shift(shiftDays);
    if (parsed.endDate() != null && !parsed.endDate().equals(end)) {
      throw locked("DAYS_CHANGED");
    }
    FormRow form = forms.findByEvent(spaceId, eventId).orElse(null);
    if (form != null) {
      forms.lockForUpdate(spaceId, eventId, form.id());
    }
    if (shiftDays == 0) {
      return OperatorEventCommandService.detail(current, features);
    }
    int checkedIn = checkInReset.countCheckedIn(spaceId, eventId);
    if (checkedIn > 0 && !parsed.confirmCheckInReset()) {
      throw new SceneException(
          ErrorCode.CONFIRMATION_REQUIRED, Map.of("checkedInCount", checkedIn));
    }
    Instant now = clock.instant();

    if (events.updateDetails(
            spaceId,
            eventId,
            current.name(),
            start,
            end,
            days.stored(),
            current.place(),
            current.timeZone())
        != 1) {
      throw new IllegalStateException("event period was not stored");
    }
    // DEC-111 §7: an ACTIVE event whose first day moves past today goes back to DRAFT. The
    // confirmation above already covers its check-ins, which DraftReturn cancels.
    int cancelled = 0;
    if (DraftReturn.returns(current.lifecycleStatus(), fromStart, start, current.zone(), now)) {
      cancelled +=
          draftReturn.apply(
              spaceId, eventId, actorId, current.lifecycleVersion(), fromStart, start, now);
    }
    // An arrival recorded for the old dates no longer stands (user decision 2026-12-10).
    cancelled += checkInReset.cancelAll(spaceId, eventId, actorId, CheckInReset.DATES_CHANGED, now);
    int moved = 0;
    if (form != null) {
      formService.followShift(spaceId, eventId, actorId, days);
      moved = shifts.shiftArrivalAnswers(spaceId, eventId, form.id(), Math.toIntExact(shiftDays));
    }
    // DEC-080 §4: the participant home header and schedule dates read the event period.
    feedVersions.bump(spaceId, eventId, FeedArea.HOME);
    feedVersions.bump(spaceId, eventId, FeedArea.SCHEDULE);
    List<UUID> recipients =
        audiences.participantIds(spaceId, eventId, Audience.of(AudienceType.ALL));
    int notified =
        recipients.isEmpty()
            ? 0
            : notifications.toParticipants(
                spaceId,
                eventId,
                recipients,
                new NotificationDraft(KIND, TARGET_TYPE, null, TITLE, period(days), false));
    Map<String, Object> detail = new LinkedHashMap<>();
    detail.put("fromStartDate", fromStart.toString());
    detail.put("fromEndDate", fromEnd.toString());
    detail.put("startDate", start.toString());
    detail.put("endDate", end.toString());
    detail.put("shiftDays", shiftDays);
    detail.put("movedAnswers", moved);
    detail.put("notified", notified);
    detail.put("cancelledCheckIns", cancelled);
    audit.save(
        spaceId,
        eventId,
        actorId,
        AuditActions.EVENT_DATES_SHIFTED,
        json.writeValueAsString(detail),
        now);

    EventProfile stored =
        events
            .findProfile(eventId)
            .orElseThrow(() -> new IllegalStateException("event disappeared after the shift"));
    return OperatorEventCommandService.detail(stored, features);
  }

  /**
   * {@code 2월 26일 (금) ~ 2월 28일 (일)}, or one day; on days apart every day, as {@code 1월 9일 (토), 1월
   * 10일 (일), 1월 17일 (일)} (#1324).
   */
  static String period(EventDays days) {
    if (days.apart()) {
      return String.join(", ", days.all().stream().map(FormPreset::dayLabel).toList());
    }
    return period(days.start(), days.end());
  }

  /** {@code 2월 26일 (금) ~ 2월 28일 (일)}, or one day. */
  static String period(LocalDate start, LocalDate end) {
    if (start.equals(end)) {
      return FormPreset.dayLabel(start);
    }
    return FormPreset.dayLabel(start) + " ~ " + FormPreset.dayLabel(end);
  }

  private void requireEventUpdate(EventAccessGate.Opened opened, UUID actorId) {
    if (opened.eventRole() == null) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    String effect =
        permissions
            .findEffect(
                opened.location().spaceId(),
                opened.location().id(),
                actorId,
                Permission.EVENT_UPDATE.name())
            .orElse(null);
    if (!PermissionEvaluator.allows(
        Permission.EVENT_UPDATE, opened.eventRole(), opened.authorityEnded(), effect)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
  }

  private static Parsed parse(JsonNode body) {
    if (body == null || !body.isObject()) {
      throw field("startDate");
    }
    for (String key : body.propertyNames()) {
      if (!KEYS.contains(key)) {
        throw field(key);
      }
    }
    LocalDate start = date(body.get("startDate"), "startDate");
    if (start == null) {
      throw field("startDate");
    }
    JsonNode confirm = body.get("confirmCheckInReset");
    if (confirm != null && !confirm.isNull() && !confirm.isBoolean()) {
      throw field("confirmCheckInReset");
    }
    return new Parsed(
        start, date(body.get("endDate"), "endDate"), confirm != null && confirm.booleanValue());
  }

  private static LocalDate date(JsonNode node, String name) {
    if (node == null || node.isNull()) {
      return null;
    }
    if (!node.isString()) {
      throw field(name);
    }
    try {
      return LocalDate.parse(node.asString());
    } catch (DateTimeParseException exception) {
      throw field(name);
    }
  }

  private static SceneException locked(String reason) {
    return new SceneException(ErrorCode.EVENT_PERIOD_LOCKED, Map.of("reason", reason));
  }

  private static SceneException field(String name) {
    return new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", name));
  }

  private record Parsed(LocalDate startDate, LocalDate endDate, boolean confirmCheckInReset) {}
}
