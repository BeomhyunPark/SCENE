package app.scene.space;

import app.scene.common.audit.AuditActions;
import app.scene.common.audit.AuditLogRepository;
import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.space.notification.SpaceNotifications;
import java.time.Clock;
import java.time.Instant;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Predicate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

/**
 * DEC-060 leave with DEC-063 blocks. One code is returned, in the order handover, last owner, held
 * owner role, then open responsibility. A block changes no access.
 *
 * <p>DEC-124: open responsibility only counts on events the person stops seeing. A kept event keeps
 * its operator row and task assignments, so its open tasks do not block. The preview has no choice
 * yet, so it counts only events that cannot be kept (Owner or accepted handover).
 *
 * <p>DEC-123: when no one else is an active member, none of those blocks apply. The person may
 * leave unless an event is running ({@code ACTIVE_EVENT}), and the space is deleted with everything
 * in it. The caller must ask for that with {@code deleteSpace}; a leave that does not match the
 * current state is {@code VALIDATION_FAILED} on that field.
 */
@Service
public class MembershipLeaveService {

  /**
   * Stored on each cleared-task audit when the person leaves. Operator removal uses its own text.
   */
  static final String LEAVE_REASON = "이탈";

  private final MemberRepository members;
  private final EventUserRepository eventUsers;
  private final MembershipTransferRepository transfers;
  private final TaskAssigneeRepository assignees;
  private final EventUserPermissionRepository permissions;
  private final AuditLogRepository auditLogs;
  private final JsonMapper json;
  private final Clock clock;
  private final SpaceNotifications spaceNotifications;
  private final SpaceDeletion spaceDeletion;

  public MembershipLeaveService(
      MemberRepository members,
      EventUserRepository eventUsers,
      MembershipTransferRepository transfers,
      TaskAssigneeRepository assignees,
      EventUserPermissionRepository permissions,
      AuditLogRepository auditLogs,
      JsonMapper json,
      Clock clock,
      SpaceNotifications spaceNotifications,
      SpaceDeletion spaceDeletion) {
    this.members = members;
    this.eventUsers = eventUsers;
    this.transfers = transfers;
    this.assignees = assignees;
    this.permissions = permissions;
    this.auditLogs = auditLogs;
    this.json = json;
    this.clock = clock;
    this.spaceNotifications = spaceNotifications;
    this.spaceDeletion = spaceDeletion;
  }

  /** Same block order as {@link #leave}. A clear preview is not a guarantee on the later leave. */
  @Transactional(readOnly = true)
  public ErrorCode leavePreview(UUID spaceId, UUID userId) {
    if (members.countActive(spaceId, userId) == 0) {
      throw new SceneException(ErrorCode.NOT_A_MEMBER);
    }
    if (spaceDeletion.soleMember(spaceId, userId)) {
      return spaceDeletion.activeEvents(spaceId).isEmpty() ? null : ErrorCode.ACTIVE_EVENT;
    }
    List<OperatedEvent> events = eventUsers.findOperated(spaceId, userId);
    return firstBlock(spaceId, userId, events, event -> !keepable(event));
  }

  /** True when leaving now would delete the space (DEC-123). No lock. */
  @Transactional(readOnly = true)
  public boolean deletesSpace(UUID spaceId, UUID userId) {
    return spaceDeletion.soleMember(spaceId, userId);
  }

  /** Running events that block the leave that deletes the space. No lock. */
  @Transactional(readOnly = true)
  public List<SpaceEvents.ActiveEvent> activeEvents(UUID spaceId) {
    return spaceDeletion.activeEvents(spaceId);
  }

  /** A leave that must not delete the space. */
  @Transactional
  public void leave(UUID spaceId, UUID userId, List<UUID> keepEventIds) {
    leave(spaceId, userId, keepEventIds, false);
  }

  /**
   * Leaves the space. When no one else is an active member, {@code deleteSpace} must be true and
   * the space is deleted; otherwise it must be false. The other-member count is read again under
   * the space row lock before anything is deleted, so an invitation accepted at the same time
   * either lands first and turns this into an ordinary leave, or waits and finds the space gone.
   */
  @Transactional
  public void leave(UUID spaceId, UUID userId, List<UUID> keepEventIds, boolean deleteSpace) {
    if (members.countActive(spaceId, userId) == 0) {
      throw new SceneException(ErrorCode.NOT_A_MEMBER);
    }
    if (spaceDeletion.soleMember(spaceId, userId)
        && spaceDeletion.lock(spaceId)
        && spaceDeletion.soleMember(spaceId, userId)) {
      deleteWithSpace(spaceId, userId, deleteSpace);
      return;
    }
    List<OperatedEvent> events = eventUsers.findOperated(spaceId, userId);
    Set<UUID> kept = keepEventIds == null ? Set.of() : new HashSet<>(keepEventIds);
    ErrorCode block =
        firstBlock(
            spaceId, userId, events, event -> !keepable(event) || !kept.contains(event.eventId()));
    if (block != null) {
      throw new SceneException(block);
    }
    if (deleteSpace) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "deleteSpace"));
    }
    if (keepEventIds == null) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "keepEventIds"));
    }
    Set<UUID> known = new HashSet<>();
    for (OperatedEvent event : events) {
      known.add(event.eventId());
    }
    for (UUID keepId : keepEventIds) {
      if (!known.contains(keepId)) {
        throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "keepEventIds"));
      }
    }
    for (OperatedEvent event : events) {
      if (!keepable(event) && keepEventIds.contains(event.eventId())) {
        throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "keepEventIds"));
      }
    }
    for (OperatedEvent event : events) {
      if (keepEventIds.contains(event.eventId())) {
        continue;
      }
      revokeEventAccess(spaceId, event.eventId(), userId, userId, LEAVE_REASON);
      if (event.handoverAccepted()
          && transfers.updateCompleted(spaceId, event.eventId(), userId) != 1) {
        throw new IllegalStateException("accepted handover was not completed");
      }
    }
    eventUsers.deleteAskTurns(spaceId, userId);
    if (members.updateLeft(spaceId, userId) != 1) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    spaceNotifications.memberLeft(spaceId, userId);
  }

  private void deleteWithSpace(UUID spaceId, UUID userId, boolean deleteSpace) {
    if (members.countActive(spaceId, userId) == 0) {
      throw new SceneException(ErrorCode.NOT_A_MEMBER);
    }
    if (!spaceDeletion.lockEventsAndFindActive(spaceId).isEmpty()) {
      throw new SceneException(ErrorCode.ACTIVE_EVENT);
    }
    if (!deleteSpace) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "deleteSpace"));
    }
    int deletedEvents = spaceDeletion.delete(spaceId);
    Map<String, Object> detail = new LinkedHashMap<>();
    detail.put("deletedEvents", deletedEvents);
    audit(spaceId, null, userId, AuditActions.SPACE_DELETED, detail, clock.instant());
  }

  /**
   * Drops one event operator. Takes them off every task they are assigned to, including DONE and
   * CANCELLED; other assignees of those tasks stay, and a primary slot they held is left empty
   * (#834). Records the override rows CASCADE would remove, then deletes {@code event_users}.
   * {@code userId} is the person who loses access. {@code actorUserId} is who did it: the person
   * leaving, or the caller of operator removal. {@code reason} is the task-audit text ({@code 이탈}
   * or {@code 운영자 제거}). The access-revoked detail keeps {@code userId} as the target. Kept events
   * must not call this.
   */
  public void revokeEventAccess(
      UUID spaceId, UUID eventId, UUID userId, UUID actorUserId, String reason) {
    if (eventUsers.findForUpdate(spaceId, eventId, userId).isEmpty()) {
      throw new IllegalStateException("event operator row was not locked");
    }
    List<AssignedTask> tasks = assignees.findForUpdate(spaceId, eventId, userId);
    if (assignees.updateCleared(spaceId, eventId, userId) != tasks.size()) {
      throw new IllegalStateException("assigned tasks were not cleared");
    }
    Instant occurredAt = clock.instant();
    for (AssignedTask task : tasks) {
      Map<String, Object> detail = new LinkedHashMap<>();
      detail.put("taskId", task.id());
      detail.put("previousAssigneeUserId", userId);
      detail.put("primary", task.primary());
      detail.put("reason", reason);
      detail.put("version", task.version() + 1);
      audit(spaceId, eventId, actorUserId, AuditActions.TASK_ASSIGNEE_CLEARED, detail, occurredAt);
    }
    String snapshot = permissions.findSnapshot(spaceId, eventId, userId);
    if (eventUsers.delete(spaceId, eventId, userId) != 1) {
      throw new IllegalStateException("event operator row was not deleted");
    }
    Map<String, Object> detail = new LinkedHashMap<>();
    detail.put("userId", userId);
    detail.put("deletedOverrides", json.readTree(snapshot));
    audit(spaceId, eventId, actorUserId, AuditActions.EVENT_ACCESS_REVOKED, detail, occurredAt);
  }

  private void audit(
      UUID spaceId,
      UUID eventId,
      UUID actorUserId,
      String action,
      Map<String, Object> detail,
      Instant occurredAt) {
    auditLogs.save(
        spaceId, eventId, actorUserId, action, json.writeValueAsString(detail), occurredAt);
  }

  /** An Owner event or one with an accepted handover cannot stay after the leave. */
  private static boolean keepable(OperatedEvent event) {
    return !event.owner() && !event.handoverAccepted();
  }

  /**
   * {@code stops} tells which events the person stops seeing; only their open tasks are {@code
   * RESPONSIBILITY}. The keep list itself is checked after the blocks.
   */
  private ErrorCode firstBlock(
      UUID spaceId, UUID userId, List<OperatedEvent> events, Predicate<OperatedEvent> stops) {
    if (transfers.countPendingFrom(spaceId, userId) > 0) {
      return ErrorCode.HANDOVER_NOT_ACCEPTED;
    }
    boolean onlySpaceOwner =
        members.countOtherOwners(spaceId, userId) == 0 && members.countOwners(spaceId, userId) > 0;
    for (OperatedEvent event : events) {
      if (event.owner() && !event.handoverAccepted() && event.otherOwners() == 0) {
        return ErrorCode.LAST_OWNER;
      }
    }
    if (onlySpaceOwner) {
      return ErrorCode.LAST_OWNER;
    }
    for (OperatedEvent event : events) {
      if (event.owner() && !event.handoverAccepted()) {
        return ErrorCode.OWNER_ROLE_HELD;
      }
    }
    for (OperatedEvent event : events) {
      if (event.openTasks() > 0 && stops.test(event)) {
        return ErrorCode.RESPONSIBILITY;
      }
    }
    return null;
  }
}
