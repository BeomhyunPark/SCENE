package app.scene.event.group;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.permission.Permission;
import app.scene.common.permission.PermissionEvaluator;
import app.scene.event.lifecycle.EventAccessGate;
import app.scene.event.lifecycle.EventLocation;
import app.scene.event.lifecycle.EventRepository;
import app.scene.space.EventUserPermissionRepository;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * Permission and event-state checks of the group board, shared by {@link GroupService} and {@link
 * GroupPublisher}. Not transactional: each check runs in the caller's transaction.
 */
@Component
class GroupAccess {

  private final EventAccessGate gate;
  private final EventRepository events;
  private final EventUserPermissionRepository permissions;

  GroupAccess(
      EventAccessGate gate, EventRepository events, EventUserPermissionRepository permissions) {
    this.gate = gate;
    this.events = events;
    this.permissions = permissions;
  }

  UUID openForWrite(UUID actorId, UUID eventId) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!allows(opened, actorId, Permission.GROUP_WRITE)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    return opened.location().spaceId();
  }

  void lockWritable(UUID spaceId, UUID eventId) {
    requireWritable(events.getForUpdate(spaceId, eventId).lifecycleStatus());
  }

  static void requireWritable(String lifecycleStatus) {
    switch (lifecycleStatus) {
      case "DRAFT", "ACTIVE" -> {}
      case "ENDED" -> throw new SceneException(ErrorCode.EVENT_ENDED);
      case "ARCHIVED" -> throw new SceneException(ErrorCode.EVENT_ARCHIVED);
      default ->
          throw new SceneException(
              ErrorCode.INVALID_STATE_TRANSITION, Map.of("eventStatus", lifecycleStatus));
    }
  }

  boolean mayReadBoard(EventAccessGate.Opened opened, UUID actorId) {
    if (allows(opened, actorId, Permission.GROUP_WRITE)) {
      return true;
    }
    return opened.membership().seesEveryEvent();
  }

  boolean mayReadPublished(EventAccessGate.Opened opened, UUID actorId) {
    if (allows(opened, actorId, Permission.EVENT_READ)) {
      return true;
    }
    return opened.membership().seesEveryEvent();
  }

  boolean allows(EventAccessGate.Opened opened, UUID actorId, Permission permission) {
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
