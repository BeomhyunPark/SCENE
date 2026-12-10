package app.scene.event.feature;

import app.scene.common.audit.AuditActions;
import app.scene.common.audit.AuditLogRepository;
import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.permission.Permission;
import app.scene.common.permission.PermissionEvaluator;
import app.scene.event.feed.FeedArea;
import app.scene.event.feed.ParticipantFeedVersions;
import app.scene.event.lifecycle.EventAccessGate;
import app.scene.event.lifecycle.EventLocation;
import app.scene.event.lifecycle.EventRepository;
import app.scene.space.EventUserPermissionRepository;
import java.time.Clock;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Turns one event's features on and off (DEC-119, #1003). Read needs effective {@code EVENT_READ}
 * or an active space owner or admin. A change needs effective {@code EVENT_LIFECYCLE}, which only
 * the event OWNER holds, and an event that is not ARCHIVED; an ENDED event may still turn on 설문·회고.
 * The order is 404 → 403 → 400 (unknown feature) → 409 state. Turning on what is on, or off what is
 * off, stores nothing and returns the list. A change writes audit {@code EVENT_FEATURE_ENABLED} or
 * {@code EVENT_FEATURE_DISABLED} ({@code feature}) and raises {@code
 * participant_feed_versions.home} so the participant home reads its {@code features} again, all in
 * one transaction. Turning off never touches the feature's own data.
 */
@Service
public class EventFeatureService {

  private final EventAccessGate gate;
  private final EventRepository events;
  private final EventFeatureRepository features;
  private final EventUserPermissionRepository permissions;
  private final AuditLogRepository auditLogs;
  private final ParticipantFeedVersions feedVersions;
  private final Clock clock;

  public EventFeatureService(
      EventAccessGate gate,
      EventRepository events,
      EventFeatureRepository features,
      EventUserPermissionRepository permissions,
      AuditLogRepository auditLogs,
      ParticipantFeedVersions feedVersions,
      Clock clock) {
    this.gate = gate;
    this.events = events;
    this.features = features;
    this.permissions = permissions;
    this.auditLogs = auditLogs;
    this.feedVersions = feedVersions;
    this.clock = clock;
  }

  @Transactional(readOnly = true)
  public EventFeatures read(UUID actorId, UUID eventId) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!allows(opened, actorId, Permission.EVENT_READ) && !opened.membership().seesEveryEvent()) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    return stored(opened.location().spaceId(), eventId);
  }

  @Transactional
  public EventFeatures set(UUID actorId, UUID eventId, String key, boolean on) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!allows(opened, actorId, Permission.EVENT_LIFECYCLE)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    EventFeature feature =
        EventFeature.find(key)
            .orElseThrow(
                () -> new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "feature")));
    UUID spaceId = opened.location().spaceId();
    if ("ARCHIVED".equals(events.getForUpdate(spaceId, eventId).lifecycleStatus())) {
      throw new SceneException(ErrorCode.EVENT_ARCHIVED);
    }
    Instant now = clock.instant();
    boolean changed =
        on
            ? features.enable(spaceId, eventId, feature, actorId, now)
            : features.disable(spaceId, eventId, feature);
    if (changed) {
      // DEC-080 §4: the participant home reloads its features.
      feedVersions.bump(spaceId, eventId, FeedArea.HOME);
      auditLogs.save(
          spaceId,
          eventId,
          actorId,
          on ? AuditActions.EVENT_FEATURE_ENABLED : AuditActions.EVENT_FEATURE_DISABLED,
          "{\"feature\":\"" + feature.key() + "\"}",
          now);
    }
    return stored(spaceId, eventId);
  }

  private EventFeatures stored(UUID spaceId, UUID eventId) {
    return new EventFeatures(EventFeatureRepository.keys(features.find(spaceId, eventId)));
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
}
