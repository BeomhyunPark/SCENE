package app.scene.space;

import app.scene.common.audit.AuditActions;
import app.scene.common.audit.AuditLogRepository;
import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.mybatis.AuthorityStatuses;
import app.scene.common.retention.RetentionSource;
import app.scene.space.mapper.AccountDeletionMapper;
import java.time.Clock;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

/**
 * 계정 삭제 (#1394): an operator leaving the app, or the app's owner acting on a deletion request.
 *
 * <p>The {@code users} row stays, because some sixty columns name who did what; its name becomes
 * {@link #DELETED_NAME} and its last activity goes. Everything that ties it to a person goes: the
 * Google sign-in with the email, the display names, sessions, push subscriptions, notifications and
 * invitations to the address. Access to every event is revoked the way leaving does it, and every
 * membership is left. A space no one else is an active member of is deleted with everything in it
 * (DEC-123). Records a law says to keep are handed to {@link RetentionSource}s first.
 *
 * <p>Blocked while it would leave a space or an event without an OWNER, while the account is the
 * new OWNER of an event still in its handover, or while a space that would go has a running event.
 * Signing in with the same Google account afterwards makes a new, empty account.
 */
@Service
public class AccountDeletion {

  public static final String DELETED_NAME = "삭제된 계정";

  /** Stored on each cleared-task audit, as leaving stores 이탈. */
  static final String REASON = "계정 삭제";

  /** Rows that are about the account alone: settings, subscriptions and what it was sent. */
  static final List<String[]> USER_ROWS =
      List.of(
          new String[] {"operator_known_devices", "user_id"},
          new String[] {"operator_push_subscriptions", "user_id"},
          new String[] {"operator_notification_mutes", "user_id"},
          new String[] {"application_seen_revisions", "user_id"},
          new String[] {"space_notifications", "recipient_user_id"},
          new String[] {"notifications", "recipient_user_id"},
          new String[] {"operator_notices", "recipient_user_id"},
          new String[] {"event_ask_turns", "user_id"},
          new String[] {"user_google_identities", "user_id"});

  static final List<String> INVITATIONS = List.of("space_invitations", "event_invitations");

  public record Space(UUID spaceId, String name, String role, boolean deleted, long events) {}

  /** {@code kind} is SPACE_OWNER, EVENT_OWNER, RECEIVING or RUNNING. */
  public record Block(String kind, String spaceName, String eventName) {}

  public record Plan(List<Space> spaces, List<Block> blocks) {}

  private final AccountDeletionMapper mapper;
  private final MembershipLeaveService leave;
  private final SpaceDeletion spaceDeletion;
  private final List<RetentionSource> retention;
  private final AuditLogRepository auditLogs;
  private final JsonMapper json;
  private final Clock clock;

  public AccountDeletion(
      AccountDeletionMapper mapper,
      MembershipLeaveService leave,
      SpaceDeletion spaceDeletion,
      List<RetentionSource> retention,
      AuditLogRepository auditLogs,
      JsonMapper json,
      Clock clock) {
    this.mapper = mapper;
    this.leave = leave;
    this.spaceDeletion = spaceDeletion;
    this.retention = retention;
    this.auditLogs = auditLogs;
    this.json = json;
    this.clock = clock;
  }

  /** What deleting the account would do, and what stops it. No lock. */
  @Transactional(readOnly = true)
  public Plan plan(UUID userId) {
    return new Plan(mapper.findSpaces(userId), blocks(userId));
  }

  /**
   * Deletes the account. {@code actorUserId} is who asked: the account itself or the app's owner.
   * Throws {@code RESOURCE_NOT_FOUND} for no such account, {@code CONFLICT} with the blocks when
   * blocked. Returns how many spaces went with it.
   */
  @Transactional
  public int delete(UUID userId, UUID actorUserId) {
    if (mapper.lockUser(userId) == null) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    List<Space> spaces = mapper.findSpaces(userId);
    // The lock invitation accept takes, so no one joins a space that is about to go.
    for (Space space : spaces) {
      if (space.deleted()) {
        spaceDeletion.lock(space.spaceId());
        spaceDeletion.lockEventsAndFindActive(space.spaceId());
      }
    }
    spaces = mapper.findSpaces(userId);
    List<Block> blocks = blocks(userId);
    if (!blocks.isEmpty()) {
      throw new SceneException(ErrorCode.CONFLICT, Map.of("blocks", blocks));
    }
    for (RetentionSource source : retention) {
      source.accountDeleted(userId);
    }
    int deletedSpaces = 0;
    for (Space space : spaces) {
      if (!space.deleted()) {
        continue;
      }
      int events = spaceDeletion.delete(space.spaceId());
      audit(
          space.spaceId(),
          actorUserId,
          AuditActions.SPACE_DELETED,
          Map.of("deletedEvents", events));
      deletedSpaces++;
    }
    for (AccountDeletionMapper.EventAccess access : mapper.findEventAccess(userId)) {
      leave.revokeEventAccess(access.spaceId(), access.eventId(), userId, actorUserId, REASON);
    }
    mapper.completeHandovers(userId);
    mapper.cancelTransfers(userId);
    mapper.leaveSpaces(userId);
    String email = mapper.findEmail(userId);
    for (String table : INVITATIONS) {
      mapper.deleteInvitations(table, userId, email);
    }
    for (String[] rows : USER_ROWS) {
      mapper.deleteUserRows(rows[0], rows[1], userId);
    }
    mapper.deleteSessions(userId.toString());
    if (mapper.anonymize(userId, DELETED_NAME) != 1) {
      throw new IllegalStateException("account was not anonymized");
    }
    Map<String, Object> detail = new LinkedHashMap<>();
    detail.put("userId", userId);
    detail.put("deletedSpaces", deletedSpaces);
    detail.put("self", userId.equals(actorUserId));
    audit(null, actorUserId, AuditActions.ACCOUNT_DELETED, detail);
    return deletedSpaces;
  }

  private List<Block> blocks(UUID userId) {
    return mapper.findBlocks(userId, AuthorityStatuses.ENDED).stream()
        .map(row -> new Block(row.kind(), row.spaceName(), row.eventName()))
        .toList();
  }

  private void audit(UUID spaceId, UUID actorUserId, String action, Map<String, Object> detail) {
    auditLogs.save(
        spaceId, null, actorUserId, action, json.writeValueAsString(detail), clock.instant());
  }
}
