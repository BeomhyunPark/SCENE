package app.scene.event.privacycleanup;

import app.scene.common.audit.AuditActions;
import app.scene.common.audit.AuditLogRepository;
import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.tenant.SpaceMembership;
import app.scene.event.application.MealCountService;
import app.scene.event.application.MealCounts;
import app.scene.event.lifecycle.EventAccessGate;
import app.scene.event.lifecycle.EventProfile;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.lifecycle.EventRow;
import app.scene.event.lifecycle.EventZone;
import app.scene.event.notification.NotificationDraft;
import app.scene.event.notification.Notifications;
import app.scene.event.notification.OperatorRecipients;
import app.scene.event.privacycleanup.mapper.PrivacyCleanupMapper;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * 행사 후 참가자 개인정보 삭제 (DEC-113, #970). Only the event's OWNER (whose handover has not ended) or an
 * active organization OWNER, only on an ENDED or ARCHIVED event, and only with the event name typed
 * back. One transaction: the anonymous numbers are counted, every row in {@link
 * PrivacyCleanupTables#CLEARED} is deleted, one {@code event_privacy_cleanups} row and one audit
 * row are written. It cannot be undone. The order of checks is 404 → 403 → 409 state → 400 name.
 *
 * <p>보관 기간 (#1395, DEC-153): the same delete runs by itself on {@link PrivacyRetention#deleteOn},
 * whatever the event's state, after the OWNERs were told {@link PrivacyRetention#WARN_DAYS} days
 * before. The OWNER may shorten the period; lengthening it is refused once someone applied, since
 * they agreed to the shorter one.
 */
@Service
public class PrivacyCleanupService {

  private static final String ENDED = "ENDED";
  private static final String ARCHIVED = "ARCHIVED";

  private final EventAccessGate gate;
  private final EventRepository events;
  private final PrivacyCleanupMapper cleanups;
  private final MealCountService meals;
  private final AuditLogRepository auditLogs;
  private final JsonMapper json;
  private final Notifications notifications;
  private final OperatorRecipients recipients;
  private final Clock clock;

  public PrivacyCleanupService(
      EventAccessGate gate,
      EventRepository events,
      PrivacyCleanupMapper cleanups,
      MealCountService meals,
      AuditLogRepository auditLogs,
      JsonMapper json,
      Notifications notifications,
      OperatorRecipients recipients,
      Clock clock) {
    this.gate = gate;
    this.events = events;
    this.cleanups = cleanups;
    this.meals = meals;
    this.auditLogs = auditLogs;
    this.json = json;
    this.notifications = notifications;
    this.recipients = recipients;
    this.clock = clock;
  }

  @Transactional(readOnly = true)
  public PrivacyCleanup read(UUID actorId, UUID eventId) {
    UUID spaceId = requireOwner(actorId, eventId);
    EventRow event =
        events
            .find(spaceId, eventId)
            .orElseThrow(() -> new SceneException(ErrorCode.RESOURCE_NOT_FOUND));
    return state(spaceId, eventId, event.lifecycleStatus());
  }

  @Transactional
  public PrivacyCleanup run(UUID actorId, UUID eventId, JsonNode body) {
    UUID spaceId = requireOwner(actorId, eventId);
    EventRow locked = events.getForUpdate(spaceId, eventId);
    String status = locked.lifecycleStatus();
    if (!ENDED.equals(status) && !ARCHIVED.equals(status)) {
      throw new SceneException(ErrorCode.INVALID_STATE_TRANSITION, Map.of("eventStatus", status));
    }
    String name =
        events.findProfile(eventId).map(EventProfile::name).orElseThrow(IllegalStateException::new);
    if (!name.equals(typedName(body))) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "eventName"));
    }

    Instant now = clock.instant();
    Cleared cleared = clear(spaceId, eventId, actorId, now);
    auditLogs.save(
        spaceId,
        eventId,
        actorId,
        AuditActions.EVENT_PRIVACY_CLEANED,
        json.writeValueAsString(
            Map.of("participants", cleared.participants(), "rows", cleared.rows())),
        now);
    return state(spaceId, eventId, status);
  }

  /**
   * 보관 기간 (#1395): {@code {"months": 1|3|6|12}}. The same OWNER rule as the delete, in any state.
   * Once the event holds someone, only a period no longer than the current one is taken (400 {@code
   * months}). A change moves the earliest delete day to {@link PrivacyRetention#WARN_DAYS} days
   * from today at least, and the OWNERs are told again before it.
   */
  @Transactional
  public PrivacyCleanup setRetention(UUID actorId, UUID eventId, JsonNode body) {
    UUID spaceId = requireOwner(actorId, eventId);
    EventRow locked = events.getForUpdate(spaceId, eventId);
    int months = months(body);
    PrivacyRetention current = cleanups.retention(spaceId, eventId);
    if (months != current.months()) {
      if (months > current.months() && cleanups.counts(spaceId, eventId).participants() > 0) {
        throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "months"));
      }
      LocalDate floor = today(current.timeZone()).plusDays(PrivacyRetention.WARN_DAYS);
      LocalDate notBefore =
          current.notBefore() != null && current.notBefore().isAfter(floor)
              ? current.notBefore()
              : floor;
      cleanups.updateRetention(spaceId, eventId, months, notBefore);
      auditLogs.save(
          spaceId,
          eventId,
          actorId,
          AuditActions.EVENT_PRIVACY_RETENTION_CHANGED,
          json.writeValueAsString(Map.of("from", current.months(), "to", months)),
          clock.instant());
    }
    return state(spaceId, eventId, locked.lifecycleStatus());
  }

  /**
   * Events to delete now, for {@link PrivacyRetentionJob}: the day has come and the OWNERs were
   * told at least {@link PrivacyRetention#WARN_DAYS} days ago.
   */
  @Transactional(readOnly = true)
  public List<PrivacyDueEvent> dueNow(Instant now) {
    return cleanups.due(now, 0, false, now.minus(Duration.ofDays(PrivacyRetention.WARN_DAYS)));
  }

  /** Events whose delete is at most a week away and whose OWNERs were not told yet. */
  @Transactional(readOnly = true)
  public List<PrivacyDueEvent> dueSoon(Instant now) {
    return cleanups.due(now, PrivacyRetention.WARN_DAYS, true, null);
  }

  /**
   * Tells the event OWNERs the day of the delete, once (#1395). Checked again under the event lock,
   * so a period changed meanwhile is not told twice.
   */
  @Transactional
  public void warn(PrivacyDueEvent due, Instant now) {
    events.getForUpdate(due.spaceId(), due.eventId());
    if (!cleanups.due(now, PrivacyRetention.WARN_DAYS, true, null).contains(due)) {
      return;
    }
    LocalDate on = cleanups.retention(due.spaceId(), due.eventId()).deleteOn();
    tellOwners(
        due,
        "PRIVACY_DELETE_SOON",
        "참가자 개인정보를 곧 삭제해요",
        on.getYear() + "년 " + on.getMonthValue() + "월 " + on.getDayOfMonth() + "일에 삭제해요.");
    cleanups.markWarned(due.spaceId(), due.eventId(), now);
  }

  /**
   * The automatic delete at the end of the retention period (#1395), the same rows as {@link #run}.
   * Checked again under the event lock. The OWNERs are told after the delete, so it stays in their
   * list (notifications of the event are among the rows deleted).
   */
  @Transactional
  public void deleteDue(PrivacyDueEvent due, Instant now) {
    events.getForUpdate(due.spaceId(), due.eventId());
    if (!cleanups
        .due(now, 0, false, now.minus(Duration.ofDays(PrivacyRetention.WARN_DAYS)))
        .contains(due)) {
      return;
    }
    Cleared cleared = clear(due.spaceId(), due.eventId(), null, now);
    tellOwners(
        due,
        "PRIVACY_DELETED",
        "참가자 개인정보를 삭제했어요",
        "보관 기간이 끝난 참가자 " + cleared.participants() + "명의 정보를 삭제했어요.");
  }

  private void tellOwners(PrivacyDueEvent due, String kind, String title, String body) {
    List<UUID> owners = recipients.owners(due.spaceId(), due.eventId());
    if (owners.isEmpty()) {
      return;
    }
    notifications.toOperators(
        due.spaceId(),
        due.eventId(),
        owners,
        new NotificationDraft(kind, "EVENT", due.eventId(), title, body, true));
  }

  private record Cleared(long participants, long rows) {}

  /** Deletes every {@link PrivacyCleanupTables#CLEARED} row and writes the cleanup row. */
  private Cleared clear(UUID spaceId, UUID eventId, UUID actorId, Instant now) {
    PrivacyCleanupCounts counts = cleanups.counts(spaceId, eventId);
    PrivacyCleanup.Kept kept = kept(counts, meals.count(spaceId, eventId));
    long rows = 0;
    Map<String, Integer> deleted = new LinkedHashMap<>();
    for (String table : PrivacyCleanupTables.CLEARED) {
      int n = cleanups.deleteEventRows(table, spaceId, eventId);
      rows += n;
      if (n > 0) {
        deleted.put(table, n);
      }
    }
    Map<String, Object> deletedDoc = new LinkedHashMap<>();
    deletedDoc.put("participants", counts.participants());
    deletedDoc.put("rows", rows);
    deletedDoc.put("tables", deleted);
    cleanups.insert(
        UUID.randomUUID(),
        spaceId,
        eventId,
        actorId,
        now,
        json.writeValueAsString(deletedDoc),
        json.writeValueAsString(kept));
    return new Cleared(counts.participants(), rows);
  }

  private LocalDate today(String timeZone) {
    return LocalDate.ofInstant(clock.instant(), EventZone.of(timeZone));
  }

  private static int months(JsonNode body) {
    JsonNode node = body == null || !body.isObject() ? null : body.get("months");
    if (node == null || !node.isInt() || !PrivacyRetention.CHOICES.contains(node.asInt())) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "months"));
    }
    return node.asInt();
  }

  private PrivacyCleanup state(UUID spaceId, UUID eventId, String status) {
    long participants = cleanups.counts(spaceId, eventId).participants();
    PrivacyRetention retention = cleanups.retention(spaceId, eventId);
    LocalDate deleteOn = participants > 0 ? retention.deleteOn() : null;
    PrivacyCleanupRow row = cleanups.latest(spaceId, eventId);
    if (row == null) {
      return new PrivacyCleanup(status, participants, null, retention.months(), deleteOn);
    }
    JsonNode deleted = json.readTree(row.deleted());
    return new PrivacyCleanup(
        status,
        participants,
        new PrivacyCleanup.Run(
            row.executedAt(),
            row.executedByDisplayName(),
            deleted.path("participants").asLong(),
            deleted.path("rows").asLong(),
            json.readValue(row.kept(), PrivacyCleanup.Kept.class)),
        retention.months(),
        deleteOn);
  }

  /**
   * Event OWNER whose handover has not ended, or an active organization OWNER. Returns the space.
   */
  private UUID requireOwner(UUID actorId, UUID eventId) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    boolean eventOwner = "OWNER".equals(opened.eventRole()) && !opened.authorityEnded();
    SpaceMembership membership = opened.membership();
    boolean spaceOwner =
        membership.kind() == SpaceMembership.Kind.ACTIVE && "OWNER".equals(membership.role());
    if (!eventOwner && !spaceOwner) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    return opened.location().spaceId();
  }

  private static PrivacyCleanup.Kept kept(PrivacyCleanupCounts counts, MealCounts mealCounts) {
    List<PrivacyCleanup.Meal> list = new ArrayList<>();
    for (MealCounts.Day day : mealCounts.days()) {
      for (MealCounts.Slot slot : day.slots()) {
        list.add(
            new PrivacyCleanup.Meal(
                day.day(), day.date(), slot.slotId(), slot.meal(), slot.planned(), slot.arrived()));
      }
    }
    return new PrivacyCleanup.Kept(
        counts.submitted(),
        counts.withdrawn(),
        counts.checkedIn(),
        counts.groups(),
        counts.rooms(),
        List.copyOf(list));
  }

  private static String typedName(JsonNode body) {
    JsonNode node = body == null || !body.isObject() ? null : body.get("eventName");
    if (node == null || !node.isString()) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "eventName"));
    }
    return node.asString().strip();
  }
}
