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
import app.scene.event.privacycleanup.mapper.PrivacyCleanupMapper;
import java.time.Clock;
import java.time.Instant;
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
  private final Clock clock;

  public PrivacyCleanupService(
      EventAccessGate gate,
      EventRepository events,
      PrivacyCleanupMapper cleanups,
      MealCountService meals,
      AuditLogRepository auditLogs,
      JsonMapper json,
      Clock clock) {
    this.gate = gate;
    this.events = events;
    this.cleanups = cleanups;
    this.meals = meals;
    this.auditLogs = auditLogs;
    this.json = json;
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
    Instant now = clock.instant();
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
    auditLogs.save(
        spaceId,
        eventId,
        actorId,
        AuditActions.EVENT_PRIVACY_CLEANED,
        json.writeValueAsString(Map.of("participants", counts.participants(), "rows", rows)),
        now);
    return state(spaceId, eventId, status);
  }

  private PrivacyCleanup state(UUID spaceId, UUID eventId, String status) {
    long participants = cleanups.counts(spaceId, eventId).participants();
    PrivacyCleanupRow row = cleanups.latest(spaceId, eventId);
    if (row == null) {
      return new PrivacyCleanup(status, participants, null);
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
            json.readValue(row.kept(), PrivacyCleanup.Kept.class)));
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
