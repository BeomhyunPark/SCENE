package app.scene.event.ask;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.permission.Permission;
import app.scene.common.permission.PermissionEvaluator;
import app.scene.event.feature.EventFeatureRepository;
import app.scene.event.lifecycle.EventAccessGate;
import app.scene.event.lifecycle.EventProfile;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.team.TeamScope;
import app.scene.space.EventUserPermissionRepository;
import app.scene.space.PermissionOverride;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** Loads {@link AskAccess}: 404 no such event, 403 for one who may not read it. */
@Component
class AskAccesses {

  private final EventAccessGate gate;
  private final EventRepository events;
  private final EventFeatureRepository features;
  private final EventUserPermissionRepository permissions;
  private final TeamScope teams;
  private final Clock clock;

  AskAccesses(
      EventAccessGate gate,
      EventRepository events,
      EventFeatureRepository features,
      EventUserPermissionRepository permissions,
      TeamScope teams,
      Clock clock) {
    this.gate = gate;
    this.events = events;
    this.features = features;
    this.permissions = permissions;
    this.teams = teams;
    this.clock = clock;
  }

  @Transactional(readOnly = true)
  public AskAccess open(UUID actorId, UUID eventId) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    boolean spaceAdmin = opened.membership().seesEveryEvent();
    if (!gate.mayRead(opened) && !spaceAdmin) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    UUID spaceId = opened.location().spaceId();
    EventProfile event =
        events
            .findProfile(eventId)
            .orElseThrow(() -> new SceneException(ErrorCode.RESOURCE_NOT_FOUND));
    return new AskAccess(
        actorId,
        eventId,
        spaceId,
        event,
        LocalDateTime.ofInstant(clock.instant(), event.zone()),
        features.find(spaceId, eventId),
        holds(opened, spaceId, eventId, actorId),
        spaceAdmin,
        teams.memberTeam(spaceId, eventId, actorId));
  }

  private Set<Permission> holds(
      EventAccessGate.Opened opened, UUID spaceId, UUID eventId, UUID actorId) {
    if (opened.eventRole() == null) {
      return Set.of();
    }
    Map<Permission, String> stored = new HashMap<>();
    for (PermissionOverride row : permissions.findAll(spaceId, eventId, actorId)) {
      Permission.find(row.permission()).ifPresent(p -> stored.put(p, row.effect()));
    }
    return PermissionEvaluator.effective(opened.eventRole(), opened.authorityEnded(), stored);
  }
}
