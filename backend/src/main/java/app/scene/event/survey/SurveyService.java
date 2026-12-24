package app.scene.event.survey;

import app.scene.common.audit.AuditActions;
import app.scene.common.audit.AuditLogRepository;
import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.permission.Permission;
import app.scene.common.permission.PermissionEvaluator;
import app.scene.common.sheet.ProtectedSheet;
import app.scene.event.audience.Audience;
import app.scene.event.audience.AudienceType;
import app.scene.event.audience.ParticipantAudience;
import app.scene.event.feed.FeedArea;
import app.scene.event.feed.ParticipantFeedVersions;
import app.scene.event.form.FieldDefinition;
import app.scene.event.form.FormFieldView;
import app.scene.event.lifecycle.EventAccessGate;
import app.scene.event.lifecycle.EventLocation;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.lifecycle.EventRow;
import app.scene.event.notification.NotificationDraft;
import app.scene.event.notification.Notifications;
import app.scene.event.participant.ParticipantSessionRepository;
import app.scene.event.survey.mapper.SurveyMapper;
import app.scene.identity.access.PersonalDataLog;
import app.scene.space.EventUserPermissionRepository;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Operator side of the post-event survey (DEC-116). Read, results and export need effective {@code
 * EVENT_READ} or an active space owner or admin, like the retrospective. Writing questions, opening
 * and closing need effective {@code EVENT_UPDATE}. Order: 404 → 403 → 400 → 409 state → 409
 * version/lock. Audit rows carry the version or a count only, never question or answer text.
 */
@Service
public class SurveyService {

  static final String DRAFT = "DRAFT";
  static final String OPEN = "OPEN";
  static final String CLOSED = "CLOSED";
  static final String ENDED = "ENDED";
  static final String ARCHIVED = "ARCHIVED";

  /** The participant notification made once, on the first opening (DEC-116 §4). */
  public static final String OPENED_KIND = "SURVEY_OPENED";

  public static final String TARGET_TYPE = "SURVEY";

  private final EventAccessGate gate;
  private final EventRepository events;
  private final SurveyMapper surveys;
  private final EventUserPermissionRepository permissions;
  private final ParticipantAudience audience;
  private final ParticipantSessionRepository sessions;
  private final Notifications notifications;
  private final ParticipantFeedVersions feedVersions;
  private final AuditLogRepository auditLogs;
  private final PersonalDataLog downloads;
  private final JsonMapper json;
  private final Clock clock;

  public SurveyService(
      EventAccessGate gate,
      EventRepository events,
      SurveyMapper surveys,
      EventUserPermissionRepository permissions,
      ParticipantAudience audience,
      ParticipantSessionRepository sessions,
      Notifications notifications,
      ParticipantFeedVersions feedVersions,
      AuditLogRepository auditLogs,
      PersonalDataLog downloads,
      JsonMapper json,
      Clock clock) {
    this.gate = gate;
    this.events = events;
    this.surveys = surveys;
    this.permissions = permissions;
    this.audience = audience;
    this.sessions = sessions;
    this.notifications = notifications;
    this.feedVersions = feedVersions;
    this.auditLogs = auditLogs;
    this.downloads = downloads;
    this.json = json;
    this.clock = clock;
  }

  /** The survey, or the recommended questions at version 0 when nothing is saved yet. */
  @Transactional(readOnly = true)
  public SurveyView read(UUID actorId, UUID eventId) {
    EventAccessGate.Opened opened = openForRead(actorId, eventId);
    UUID spaceId = opened.location().spaceId();
    return view(spaceId, eventId, eventStatus(spaceId, eventId));
  }

  /** Replaces the question list. {@code {"questions": [...], "expectedVersion": n}}. */
  @Transactional
  public SurveyView writeQuestions(UUID actorId, UUID eventId, JsonNode body) {
    EventAccessGate.Opened opened = openForWrite(actorId, eventId);
    int expectedVersion = requiredVersion(body);
    UUID spaceId = opened.location().spaceId();
    SurveyRow row = surveys.find(spaceId, eventId);
    List<FieldDefinition> current =
        row == null
            ? SurveyQuestions.defaults(eventId)
            : SurveyQuestions.read(json, row.questions());
    boolean locked = row != null && row.responseCount() > 0;
    List<FieldDefinition> next = SurveyQuestions.parse(body, current, locked);
    EventRow event = events.getForUpdate(spaceId, eventId);
    if (ARCHIVED.equals(event.lifecycleStatus())) {
      throw new SceneException(ErrorCode.EVENT_ARCHIVED);
    }
    Instant now = clock.instant();
    String stored = SurveyQuestions.write(json, next);
    boolean written =
        expectedVersion == 0
            ? surveys.insertFirst(spaceId, eventId, stored, actorId, now) == 1
            : surveys.updateQuestions(spaceId, eventId, stored, expectedVersion, actorId, now) == 1;
    if (!written) {
      SurveyRow latest = surveys.find(spaceId, eventId);
      throw new SceneException(
          ErrorCode.CONCURRENT_MODIFICATION,
          Map.of("version", latest == null ? 0 : latest.version()));
    }
    audit(spaceId, eventId, actorId, AuditActions.EVENT_SURVEY_UPDATED, now);
    return view(spaceId, eventId, event.lifecycleStatus());
  }

  /**
   * Opens the survey to participants. Only an ENDED event. Saves the recommended questions first
   * when nothing is saved. Refused with {@code EVENT_ENDED} once participant sessions are gone
   * (nobody could answer). The first opening sends one {@code SURVEY_OPENED} notification to every
   * active participant; opening again after closing sends none. Already open is answered as is.
   */
  @Transactional
  public SurveyView open(UUID actorId, UUID eventId) {
    EventAccessGate.Opened opened = openForWrite(actorId, eventId);
    UUID spaceId = opened.location().spaceId();
    EventRow event = events.getForUpdate(spaceId, eventId);
    requireEnded(event);
    Instant now = clock.instant();
    SurveyRow row = surveys.find(spaceId, eventId);
    if (row == null) {
      surveys.insertFirst(
          spaceId,
          eventId,
          SurveyQuestions.write(json, SurveyQuestions.defaults(eventId)),
          actorId,
          now);
      row = surveys.find(spaceId, eventId);
    }
    if (OPEN.equals(row.status())) {
      return view(spaceId, eventId, event.lifecycleStatus());
    }
    // Nobody can answer once participant sessions are gone, so do not open (nor notify).
    if (!sessions.isWithinSessionWindow(spaceId, eventId, now)) {
      throw new SceneException(ErrorCode.EVENT_ENDED, Map.of("reason", "SESSION_WINDOW_PASSED"));
    }
    boolean first = row.notifiedAt() == null;
    surveys.updateStatus(spaceId, eventId, OPEN, actorId, now);
    feedVersions.bump(spaceId, eventId, FeedArea.HOME);
    if (first) {
      List<UUID> participants =
          audience.participantIds(spaceId, eventId, Audience.of(AudienceType.ALL));
      notifications.toParticipants(
          spaceId,
          eventId,
          participants,
          new NotificationDraft(OPENED_KIND, TARGET_TYPE, eventId, "설문이 열렸어요", null, false));
    }
    audit(spaceId, eventId, actorId, AuditActions.EVENT_SURVEY_OPENED, now);
    return view(spaceId, eventId, event.lifecycleStatus());
  }

  /** Stops taking responses. Responses stay. Already closed or never opened is answered as is. */
  @Transactional
  public SurveyView close(UUID actorId, UUID eventId) {
    EventAccessGate.Opened opened = openForWrite(actorId, eventId);
    UUID spaceId = opened.location().spaceId();
    EventRow event = events.getForUpdate(spaceId, eventId);
    if (ARCHIVED.equals(event.lifecycleStatus())) {
      throw new SceneException(ErrorCode.EVENT_ARCHIVED);
    }
    SurveyRow row = surveys.find(spaceId, eventId);
    if (row == null || !OPEN.equals(row.status())) {
      return view(spaceId, eventId, event.lifecycleStatus());
    }
    Instant now = clock.instant();
    surveys.updateStatus(spaceId, eventId, CLOSED, actorId, now);
    feedVersions.bump(spaceId, eventId, FeedArea.HOME);
    audit(spaceId, eventId, actorId, AuditActions.EVENT_SURVEY_CLOSED, now);
    return view(spaceId, eventId, event.lifecycleStatus());
  }

  /** Counts and texts without names (DEC-116 §5). */
  @Transactional(readOnly = true)
  public SurveyResults results(UUID actorId, UUID eventId) {
    EventAccessGate.Opened opened = openForRead(actorId, eventId);
    UUID spaceId = opened.location().spaceId();
    SurveyRow row = surveys.find(spaceId, eventId);
    List<FieldDefinition> questions =
        row == null
            ? SurveyQuestions.defaults(eventId)
            : SurveyQuestions.read(json, row.questions());
    List<SurveyResponseRow> responses =
        row == null ? List.of() : surveys.findResponses(spaceId, eventId);
    return SurveyTally.results(json, questions, responses, activeCount(spaceId, eventId));
  }

  /**
   * One row per response, one column per question, no name, phone or time (DEC-116 §5). Rows are in
   * random id order. Each download stores one audit row with the count only.
   */
  @Transactional
  public ExportFile export(UUID actorId, UUID eventId, String purpose, String password) {
    ProtectedSheet.check(purpose, password);
    EventAccessGate.Opened opened = openForRead(actorId, eventId);
    UUID spaceId = opened.location().spaceId();
    SurveyRow row = surveys.find(spaceId, eventId);
    List<FieldDefinition> questions =
        row == null
            ? SurveyQuestions.defaults(eventId)
            : SurveyQuestions.read(json, row.questions());
    List<SurveyResponseRow> responses =
        row == null ? List.of() : surveys.findResponses(spaceId, eventId);
    List<List<String>> rows = SurveyTally.csvRows(json, questions, responses);
    Instant now = clock.instant();
    auditLogs.save(
        spaceId,
        eventId,
        actorId,
        AuditActions.EVENT_SURVEY_EXPORTED,
        "{\"count\":" + responses.size() + ",\"protected\":true}",
        now);
    downloads.downloaded(
        actorId,
        spaceId,
        eventId,
        "POST /api/v1/operator/events/{eventId}/survey/export",
        List.of(),
        purpose.strip());
    return new ExportFile(ProtectedSheet.write("설문", rows, List.of(), password), responses.size());
  }

  /** The protected .xlsx bytes and how many responses it holds (#1406). */
  public record ExportFile(byte[] body, int count) {}

  private SurveyView view(UUID spaceId, UUID eventId, String eventStatus) {
    SurveyRow row = surveys.find(spaceId, eventId);
    long participants = activeCount(spaceId, eventId);
    if (row == null) {
      return new SurveyView(
          DRAFT,
          false,
          views(SurveyQuestions.defaults(eventId)),
          0,
          null,
          null,
          null,
          null,
          0,
          participants,
          false);
    }
    return new SurveyView(
        row.status(),
        OPEN.equals(row.status()) && ENDED.equals(eventStatus),
        views(SurveyQuestions.read(json, row.questions())),
        row.version(),
        row.openedAt(),
        row.closedAt(),
        row.updatedAt(),
        row.updatedByDisplayName(),
        row.responseCount(),
        participants,
        row.responseCount() > 0);
  }

  private long activeCount(UUID spaceId, UUID eventId) {
    return audience.participantIds(spaceId, eventId, Audience.of(AudienceType.ALL)).size();
  }

  private static List<FormFieldView> views(List<FieldDefinition> questions) {
    List<FormFieldView> out = new ArrayList<>();
    for (FieldDefinition question : questions) {
      out.add(question.view());
    }
    return out;
  }

  private String eventStatus(UUID spaceId, UUID eventId) {
    return events
        .find(spaceId, eventId)
        .map(EventRow::lifecycleStatus)
        .orElseThrow(() -> new SceneException(ErrorCode.RESOURCE_NOT_FOUND));
  }

  private static void requireEnded(EventRow event) {
    if (ARCHIVED.equals(event.lifecycleStatus())) {
      throw new SceneException(ErrorCode.EVENT_ARCHIVED);
    }
    if (!ENDED.equals(event.lifecycleStatus())) {
      throw new SceneException(
          ErrorCode.INVALID_STATE_TRANSITION, Map.of("eventStatus", event.lifecycleStatus()));
    }
  }

  private void audit(UUID spaceId, UUID eventId, UUID actorId, String action, Instant now) {
    SurveyRow row = surveys.find(spaceId, eventId);
    auditLogs.save(spaceId, eventId, actorId, action, "{\"version\":" + row.version() + "}", now);
  }

  private EventAccessGate.Opened openForRead(UUID actorId, UUID eventId) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!allows(opened, actorId, Permission.EVENT_READ) && !opened.membership().seesEveryEvent()) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    return opened;
  }

  private EventAccessGate.Opened openForWrite(UUID actorId, UUID eventId) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!allows(opened, actorId, Permission.EVENT_UPDATE)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    return opened;
  }

  private boolean allows(EventAccessGate.Opened opened, UUID actorId, Permission permission) {
    if (opened.eventRole() == null) {
      return false;
    }
    EventLocation location = opened.location();
    String effect =
        permissions
            .findEffect(location.spaceId(), location.id(), actorId, permission.name())
            .orElse(null);
    return PermissionEvaluator.allows(
        permission, opened.eventRole(), opened.authorityEnded(), effect);
  }

  private static int requiredVersion(JsonNode body) {
    JsonNode node = body == null || !body.isObject() ? null : body.get("expectedVersion");
    if (node == null || !node.isIntegralNumber() || !node.canConvertToInt() || node.asInt() < 0) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "expectedVersion"));
    }
    return node.asInt();
  }
}
