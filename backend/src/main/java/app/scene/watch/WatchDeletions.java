package app.scene.watch;

import app.scene.common.audit.AuditActions;
import app.scene.common.audit.AuditLogRepository;
import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.event.erasure.ParticipantErasure;
import app.scene.space.AccountDeletion;
import app.scene.space.SpaceDeletion;
import app.scene.space.SpaceEvents;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 삭제 요청 (#1394): the app's owner finds who asked, by the email they signed in with or the phone
 * they applied with, and deletes them, or deletes an organization. Names come masked, like the rest
 * of the overview; an email or a phone number is never sent back.
 */
@Service
class WatchDeletions {

  /**
   * What was found. Only one of the lists has anything: an email finds accounts, a phone people.
   */
  record Found(List<Account> accounts, List<Participant> participants) {}

  /** {@code blocks} empty means it can go now. SELF: the app owner's own account, never here. */
  record Account(
      UUID userId,
      String name,
      Instant signedUpAt,
      Instant lastActiveAt,
      List<AccountDeletion.Space> spaces,
      List<AccountDeletion.Block> blocks) {}

  record Participant(
      UUID participantId,
      String name,
      String spaceName,
      String eventName,
      LocalDate startDate,
      LocalDate endDate,
      Instant appliedAt) {}

  private final WatchMapper mapper;
  private final AccountDeletion accounts;
  private final ParticipantErasure participants;
  private final SpaceDeletion spaces;
  private final AuditLogRepository auditLogs;
  private final Clock clock;

  WatchDeletions(
      WatchMapper mapper,
      AccountDeletion accounts,
      ParticipantErasure participants,
      SpaceDeletion spaces,
      AuditLogRepository auditLogs,
      Clock clock) {
    this.mapper = mapper;
    this.accounts = accounts;
    this.participants = participants;
    this.spaces = spaces;
    this.auditLogs = auditLogs;
    this.clock = clock;
  }

  @Transactional(readOnly = true)
  public Found find(String query, UUID watcher) {
    String q = query == null ? "" : query.strip();
    if (q.contains("@")) {
      List<Account> found = new ArrayList<>();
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
      return new Found(found, List.of());
    }
    return new Found(
        List.of(),
        participants.findByPhone(q).stream()
            .map(
                person ->
                    new Participant(
                        person.participantId(),
                        NameMask.mask(person.name()),
                        person.spaceName(),
                        person.eventName(),
                        person.startDate(),
                        person.endDate(),
                        person.appliedAt()))
            .toList());
  }

  public int deleteAccount(UUID userId, UUID watcher) {
    if (userId.equals(watcher)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    return accounts.delete(userId, watcher);
  }

  public void deleteParticipant(UUID participantId, UUID watcher) {
    participants.delete(participantId, watcher);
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
