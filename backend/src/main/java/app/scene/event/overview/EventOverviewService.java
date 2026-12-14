package app.scene.event.overview;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.permission.Permission;
import app.scene.common.permission.PermissionEvaluator;
import app.scene.event.lifecycle.EventAccessGate;
import app.scene.event.lifecycle.EventLocation;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.lifecycle.EventRow;
import app.scene.event.lifecycle.EventWriteGuard;
import app.scene.event.overview.mapper.EventOverviewMapper;
import app.scene.space.EventUserPermissionRepository;
import java.time.Clock;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;

/**
 * 행사 개요 (#1208). Read needs effective {@code EVENT_READ} or an active space owner or admin. Write
 * needs effective {@code EVENT_UPDATE} and an event that is not ARCHIVED; it replaces all three
 * values (a key left out or blank is cleared). Order: 404 → 403 → 400 → 409 state. No version and
 * no audit row, as the event name patch.
 */
@Service
public class EventOverviewService {

  static final int PURPOSE_MAX = 200;
  static final int AUDIENCE_MAX = 100;
  static final long BUDGET_MAX = 10_000_000_000L;

  private final EventAccessGate gate;
  private final EventRepository events;
  private final EventOverviewMapper overviews;
  private final EventUserPermissionRepository permissions;
  private final Clock clock;

  public EventOverviewService(
      EventAccessGate gate,
      EventRepository events,
      EventOverviewMapper overviews,
      EventUserPermissionRepository permissions,
      Clock clock) {
    this.gate = gate;
    this.events = events;
    this.overviews = overviews;
    this.permissions = permissions;
    this.clock = clock;
  }

  @Transactional(readOnly = true)
  public EventOverview read(UUID actorId, UUID eventId) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!allows(opened, actorId, Permission.EVENT_READ) && !opened.membership().seesEveryEvent()) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    return stored(opened.location().spaceId(), eventId);
  }

  /** What the AI plan reads (#1208); the caller has already checked access. */
  @Transactional(readOnly = true)
  public EventOverview stored(UUID spaceId, UUID eventId) {
    EventOverview found = overviews.find(spaceId, eventId);
    return found == null ? EventOverview.EMPTY : found;
  }

  @Transactional
  public EventOverview write(UUID actorId, UUID eventId, JsonNode body) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!allows(opened, actorId, Permission.EVENT_UPDATE)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    String purpose = text(body, "purpose", PURPOSE_MAX);
    String audience = text(body, "audience", AUDIENCE_MAX);
    Long budget = budget(body);
    UUID spaceId = opened.location().spaceId();
    EventRow locked = events.getForUpdate(spaceId, eventId);
    EventWriteGuard.requireDataOpen(locked.lifecycleStatus());
    overviews.upsert(spaceId, eventId, purpose, audience, budget, actorId, clock.instant());
    return new EventOverview(purpose, audience, budget);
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

  /** Null when left out, null or blank; a non-string or one too long is 400. */
  private static String text(JsonNode body, String field, int max) {
    JsonNode node = body == null || !body.isObject() ? null : body.get(field);
    if (node == null || node.isNull()) {
      return null;
    }
    if (!node.isString()) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", field));
    }
    String value = node.asString().strip();
    if (value.length() > max) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", field));
    }
    return value.isEmpty() ? null : value;
  }

  private static Long budget(JsonNode body) {
    JsonNode node = body == null || !body.isObject() ? null : body.get("budgetWon");
    if (node == null || node.isNull()) {
      return null;
    }
    if (!node.isIntegralNumber()
        || !node.canConvertToLong()
        || node.asLong() < 0
        || node.asLong() > BUDGET_MAX) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "budgetWon"));
    }
    return node.asLong();
  }
}
