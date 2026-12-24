package app.scene.watch;

import app.scene.common.audit.AuditActions;
import app.scene.common.audit.AuditLogRepository;
import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.space.AccountDeletion;
import app.scene.space.SpaceDeletion;
import app.scene.space.SpaceEvents;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 삭제 요청 (#1394): the app's owner finds an account by the email it signed in with and deletes it, or
 * deletes an organization. Names come masked, like the rest of the overview; an email is never sent
 * back. A participant is never found or deleted here: that is the church's operator's to do in
 * their own event (DEC-155).
 */
@Service
class WatchDeletions {

  /** The account signed in with the email, if any. */
  record Found(List<Account> accounts) {}

  /** {@code blocks} empty means it can go now. SELF: the app owner's own account, never here. */
  record Account(
      UUID userId,
      String name,
      Instant signedUpAt,
      Instant lastActiveAt,
      List<AccountDeletion.Space> spaces,
      List<AccountDeletion.Block> blocks) {}

  private final WatchMapper mapper;
  private final AccountDeletion accounts;
  private final SpaceDeletion spaces;
  private final AuditLogRepository auditLogs;
  private final Clock clock;

  WatchDeletions(
      WatchMapper mapper,
      AccountDeletion accounts,
      SpaceDeletion spaces,
      AuditLogRepository auditLogs,
      Clock clock) {
    this.mapper = mapper;
    this.accounts = accounts;
    this.spaces = spaces;
    this.auditLogs = auditLogs;
    this.clock = clock;
  }

  @Transactional(readOnly = true)
  public Found find(String query, UUID watcher) {
    String q = query == null ? "" : query.strip();
    List<Account> found = new ArrayList<>();
    if (q.contains("@")) {
      for (WatchMapper.AccountRow row : mapper.findAccountsByEmail(q)) {
        AccountDeletion.Plan plan = accounts.plan(row.userId());
        List<AccountDeletion.Block> blocks =
            row.userId().equals(watcher)
                ? List.of(new AccountDeletion.Block("SELF", null, null))
                : plan.blocks();
        found.add(
            new Account(
                row.userId(),
                NameMask.mask(row.name()),
                row.signedUpAt(),
                row.lastActiveAt(),
                plan.spaces(),
                blocks));
      }
    }
    return new Found(found);
  }

  public int deleteAccount(UUID userId, UUID watcher) {
    if (userId.equals(watcher)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    return accounts.delete(userId, watcher);
  }

  /** The name must be typed back, as 개인정보 삭제 asks for the event's. */
  @Transactional
  public int deleteSpace(UUID spaceId, String typedName, UUID watcher) {
    String name = mapper.lockSpaceName(spaceId);
    if (name == null) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    if (typedName == null || !name.equals(typedName.strip())) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "name"));
    }
    List<SpaceEvents.ActiveEvent> running = spaces.lockEventsAndFindActive(spaceId);
    if (!running.isEmpty()) {
      throw new SceneException(
          ErrorCode.ACTIVE_EVENT,
          Map.of("events", running.stream().map(SpaceEvents.ActiveEvent::name).toList()));
    }
    int events = spaces.delete(spaceId);
    auditLogs.save(
        spaceId,
        null,
        watcher,
        AuditActions.SPACE_DELETED,
        "{\"deletedEvents\":" + events + ",\"byWatch\":true}",
        clock.instant());
    return events;
  }
}
