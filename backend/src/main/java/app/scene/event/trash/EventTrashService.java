package app.scene.event.trash;

import app.scene.common.audit.AuditActions;
import app.scene.common.audit.AuditLogRepository;
import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.tenant.OperatorAccess;
import app.scene.common.tenant.SpaceMembership;
import app.scene.event.trash.mapper.EventTrashMapper;
import app.scene.space.plan.SpacePlans;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

/**
 * Trash, restore, list and purge (#888). Only an active organization owner or admin, the people who
 * may create events, may trash or restore, and only a prepared (DRAFT), ended or archived event
 * goes to the trash (#905). A stranger to the organization gets 404, a member who left {@code
 * NOT_A_MEMBER}, any other member {@code FORBIDDEN}, and an event still running {@code
 * INVALID_STATE_TRANSITION}.
 */
@Service
public class EventTrashService {

  /** How long a trashed event can be restored before it is deleted for good. */
  public static final Duration RETENTION = Duration.ofDays(30);

  private final EventTrashMapper trash;
  private final OperatorAccess access;
  private final AuditLogRepository auditLogs;
  private final JsonMapper json;
  private final Clock clock;
  private final SpacePlans plans;

  public EventTrashService(
      EventTrashMapper trash,
      OperatorAccess access,
      AuditLogRepository auditLogs,
      JsonMapper json,
      Clock clock,
      SpacePlans plans) {
    this.trash = trash;
    this.access = access;
    this.auditLogs = auditLogs;
    this.json = json;
    this.clock = clock;
    this.plans = plans;
  }

  @Transactional
  public void moveToTrash(UUID actorId, UUID eventId) {
    TrashedEventRow row = trash.findForUpdate(eventId);
    if (row == null || row.deletedAt() != null) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    requireAdmin(actorId, row.spaceId());
    if ("ACTIVE".equals(row.lifecycleStatus())) {
      throw new SceneException(ErrorCode.INVALID_STATE_TRANSITION);
    }
    Instant now = clock.instant();
    if (trash.trash(row.spaceId(), eventId, actorId, now) != 1) {
      throw new SceneException(ErrorCode.CONCURRENT_MODIFICATION);
    }
    audit(row, actorId, AuditActions.EVENT_TRASHED, now);
  }

  @Transactional
  public void restore(UUID actorId, UUID eventId) {
    TrashedEventRow row = trash.findForUpdate(eventId);
    if (row == null || row.deletedAt() == null) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    requireAdmin(actorId, row.spaceId());
    // A prepared event counts toward the plan again once it is back, as a new one would (#905).
    if ("DRAFT".equals(row.lifecycleStatus())) {
      plans.ensureCanCreateEvent(row.spaceId());
    }
    if (trash.restore(row.spaceId(), eventId) != 1) {
      throw new SceneException(ErrorCode.CONCURRENT_MODIFICATION);
    }
    audit(row, actorId, AuditActions.EVENT_RESTORED, clock.instant());
  }

  public List<TrashedEventItem> list(UUID actorId, UUID spaceId) {
    requireAdmin(actorId, spaceId);
    return trash.findTrashed(spaceId).stream()
        .map(
            row ->
                new TrashedEventItem(
                    row.id(), row.name(), row.deletedAt(), row.deletedAt().plus(RETENTION)))
        .toList();
  }

  /** Trashed events whose 30 days are over at {@code now}. */
  public List<TrashedEventRow> due(Instant now) {
    return trash.findDue(now.minus(RETENTION));
  }

  /**
   * Deletes one due event and every row that belongs to it, in one transaction. A row restored or
   * already purged since {@link #due} was read is left alone.
   */
  @Transactional
  public boolean purge(UUID eventId, Instant now) {
    TrashedEventRow row = trash.findForUpdate(eventId);
    if (row == null || row.deletedAt() == null || row.deletedAt().plus(RETENTION).isAfter(now)) {
      return false;
    }
    for (String table : EventPurge.TABLES) {
      trash.deleteEventRows(table, row.spaceId(), eventId);
    }
    if (trash.deleteEvent(row.spaceId(), eventId) != 1) {
      throw new IllegalStateException("trashed event was not deleted");
    }
    audit(row, row.deletedBy(), AuditActions.EVENT_PURGED, now);
    return true;
  }

  private void requireAdmin(UUID actorId, UUID spaceId) {
    SpaceMembership membership = access.spaceMembership(actorId, spaceId);
    if (membership.kind() == SpaceMembership.Kind.ABSENT) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    if (membership.kind() != SpaceMembership.Kind.ACTIVE) {
      throw new SceneException(ErrorCode.NOT_A_MEMBER);
    }
    if (!membership.mayCreateEvents()) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
  }

  private void audit(TrashedEventRow row, UUID actorId, String action, Instant at) {
    auditLogs.save(
        row.spaceId(),
        row.id(),
        actorId,
        action,
        json.writeValueAsString(Map.of("name", row.name())),
        at);
  }
}
