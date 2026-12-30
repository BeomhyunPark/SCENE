package app.scene.event.notification;

import app.scene.event.notification.mapper.NotificationMapper;
import app.scene.event.notification.mapper.NotificationQueryMapper;
import app.scene.event.notification.param.NotificationParam;
import app.scene.event.notification.push.ParticipantPush;
import java.time.Clock;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * The shared notification list of participants and operators (DEC-080 §7, {@code notifications}).
 * Everything is in the database; nothing is kept in memory.
 *
 * <p><b>Making.</b> A publish path calls {@link #toParticipants} or {@link #toOperators} inside its
 * own transaction, so a rolled back publish leaves no notification. Recipients are fixed at that
 * moment (for example {@code ParticipantAudience.participantIds}); leave out the person who caused
 * it. An unread row with the same recipient, {@code kind} and target is merged: it is deleted and a
 * new row with a new {@code seq} and {@code count + 1} goes in (§7.3). One SQL statement handles up
 * to {@link #INSERT_CHUNK} recipients, so 200 participants are one statement.
 *
 * <p>Two makers for the same recipient, kind and target at the same instant can each leave one
 * unread row; callers that publish hold the event row lock, so this does not happen in practice.
 *
 * <p><b>Push.</b> {@link #toParticipants} hands the same recipients to {@link ParticipantPush},
 * which sends a web push after commit for the kinds it sends (D7, DEC-098). Who gets what is
 * decided here only.
 *
 * <p><b>Reading.</b> {@link #summary} (latest {@code seq} and unread count, one statement), {@link
 * #page}, {@link #markRead}. For notices: {@link #markTargetReadForAll} when a notice is archived
 * and {@link #unreadTargets} for the list's {@code unread} flag.
 */
@Component
public class Notifications {

  /** The unread count stops here; the screen shows "99+" (DEC-080 §4). */
  public static final int UNREAD_CAP = 100;

  static final int INSERT_CHUNK = 1000;

  private final NotificationMapper notifications;
  private final NotificationQueryMapper queries;
  private final Clock clock;
  private final ParticipantPush push;
  private final OperatorNotificationSettings operatorSettings;

  public Notifications(
      NotificationMapper notifications,
      NotificationQueryMapper queries,
      Clock clock,
      ParticipantPush push,
      OperatorNotificationSettings operatorSettings) {
    this.notifications = notifications;
    this.queries = queries;
    this.clock = clock;
    this.push = push;
    this.operatorSettings = operatorSettings;
  }

  /** One notification for each participant id, in the caller's transaction. Returns rows made. */
  @Transactional(propagation = Propagation.MANDATORY)
  public int toParticipants(
      UUID spaceId, UUID eventId, Collection<UUID> participantIds, NotificationDraft draft) {
    int made = insert(spaceId, eventId, RecipientKind.PARTICIPANT, participantIds, draft);
    push.notified(spaceId, eventId, participantIds, draft);
    return made;
  }

  /**
   * One notification for each operator user id, in the caller's transaction. Operators who turned
   * the kind's topic off get none (#1212).
   */
  @Transactional(propagation = Propagation.MANDATORY)
  public int toOperators(
      UUID spaceId, UUID eventId, Collection<UUID> userIds, NotificationDraft draft) {
    List<UUID> to = operatorSettings.receiving(spaceId, eventId, userIds, draft.kind());
    int made = insert(spaceId, eventId, RecipientKind.OPERATOR, to, draft);
    push.operatorsNotified(spaceId, eventId, to, draft);
    return made;
  }

  private int insert(
      UUID spaceId,
      UUID eventId,
      RecipientKind kind,
      Collection<UUID> recipientIds,
      NotificationDraft draft) {
    List<UUID> unique = new ArrayList<>(new LinkedHashSet<>(recipientIds));
    unique.remove(null);
    int made = 0;
    for (int from = 0; from < unique.size(); from += INSERT_CHUNK) {
      List<UUID> chunk = unique.subList(from, Math.min(unique.size(), from + INSERT_CHUNK));
      made +=
          notifications.insertMerged(
              NotificationParam.of(spaceId, eventId)
                  .recipients(kind, chunk)
                  .draft(draft)
                  .at(clock.instant()));
    }
    return made;
  }

  /** Latest {@code seq} (0 with none) and unread count up to {@link #UNREAD_CAP}. One statement. */
  public NotificationSummary summary(NotificationRecipient recipient) {
    NotificationSummaryRow row = queries.findSummary(NotificationParam.of(recipient));
    long latest = row == null || row.latestSeq() == null ? 0 : row.latestSeq();
    int unread = row == null ? 0 : Math.min(row.unreadCount(), UNREAD_CAP);
    return new NotificationSummary(latest, unread);
  }

  /** Newest first, {@code seq < before}. Reading does not mark anything read. */
  public NotificationPage page(NotificationRecipient recipient, NotificationListQuery query) {
    List<NotificationRow> rows =
        queries.findPage(
            NotificationParam.of(recipient).before(query.before()).limit(query.limit() + 1));
    boolean more = rows.size() > query.limit();
    List<Notification> items = new ArrayList<>();
    for (NotificationRow row : rows.subList(0, Math.min(rows.size(), query.limit()))) {
      items.add(row.toItem());
    }
    Long nextBefore = more ? items.get(items.size() - 1).seq() : null;
    return new NotificationPage(items, summary(recipient).unreadCount(), nextBefore);
  }

  /**
   * Marks the recipient's unread notifications read and returns the new unread count. Ids of other
   * recipients change nothing and give the same answer. Already read rows keep {@code readAt}.
   */
  @Transactional
  public UnreadCount markRead(NotificationRecipient recipient, NotificationReadRequest request) {
    NotificationParam param = NotificationParam.of(recipient).at(clock.instant());
    if (request.notificationIds() != null) {
      param.ids(request.notificationIds());
    } else if (request.target() != null) {
      param.target(request.target().type(), request.target().id());
    } else {
      param.upToSeq(request.upToSeq());
    }
    notifications.markRead(param);
    return new UnreadCount(summary(recipient).unreadCount());
  }

  /**
   * Marks every recipient's unread notifications that point at one target read, in the caller's
   * transaction (DEC-082 §6: archiving a notice).
   */
  @Transactional(propagation = Propagation.MANDATORY)
  public int markTargetReadForAll(UUID spaceId, UUID eventId, String targetType, UUID targetId) {
    return notifications.markTargetReadForAll(
        NotificationParam.of(spaceId, eventId).target(targetType, targetId).at(clock.instant()));
  }

  /**
   * Points every notification of the event that points at one of {@code fromIds} at {@code toId}
   * instead, read or not, for every recipient, in the caller's transaction. A new revision of an
   * application is a new {@code applications} row, so the notifications about the participant's
   * earlier rows move to the current one before the next one merges with them (I3, DEC-080
   * Follow-up #436). One statement. Returns rows moved.
   */
  @Transactional(propagation = Propagation.MANDATORY)
  public int retarget(
      UUID spaceId, UUID eventId, String targetType, Collection<UUID> fromIds, UUID toId) {
    List<UUID> from = new ArrayList<>(new LinkedHashSet<>(fromIds));
    from.remove(toId);
    from.remove(null);
    if (from.isEmpty()) {
      return 0;
    }
    return notifications.retarget(
        NotificationParam.of(spaceId, eventId).target(targetType, toId).ids(from));
  }

  /**
   * Which of {@code targetIds} have an unread notification of {@code targetType} for the recipient
   * (DEC-082 §5 {@code unread}). One statement for the whole list.
   */
  public Set<UUID> unreadTargets(
      NotificationRecipient recipient, String targetType, Collection<UUID> targetIds) {
    if (targetIds.isEmpty()) {
      return Set.of();
    }
    return new HashSet<>(
        queries.findUnreadTargets(
            NotificationParam.of(recipient).target(targetType, null).ids(targetIds)));
  }

  /**
   * Participant read counts of the given targets (D6): who received a notification pointing at
   * each, still has a {@code SUBMITTED} application, and has none of them unread. A target nobody
   * active received is missing from the map. One statement; reads only.
   */
  public Map<UUID, TargetReads> participantReads(
      UUID spaceId, UUID eventId, String targetType, Collection<UUID> targetIds) {
    if (targetIds.isEmpty()) {
      return Map.of();
    }
    Map<UUID, TargetReads> out = new HashMap<>();
    for (TargetReads row :
        queries.findParticipantReads(
            spaceId, eventId, targetType, new ArrayList<>(new LinkedHashSet<>(targetIds)))) {
      out.put(row.targetId(), row);
    }
    return out;
  }

  /**
   * The same people as {@link #participantReads}, one by one (DEC-178): a notice for picked people
   * counts only those it is for now. One statement; reads only.
   */
  public List<ParticipantRead> participantReadStates(
      UUID spaceId, UUID eventId, String targetType, Collection<UUID> targetIds) {
    return targetIds.isEmpty()
        ? List.of()
        : queries.findParticipantReadStates(
            spaceId, eventId, targetType, new ArrayList<>(new LinkedHashSet<>(targetIds)));
  }

  /** Whether the recipient has an unread notification pointing at the target. */
  public boolean hasUnread(NotificationRecipient recipient, String targetType, UUID targetId) {
    return unreadTargets(recipient, targetType, List.of(targetId)).contains(targetId);
  }
}
