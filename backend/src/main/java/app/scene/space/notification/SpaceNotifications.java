package app.scene.space.notification;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.tenant.OperatorAccess;
import app.scene.common.tenant.SpaceMembership;
import app.scene.space.notification.mapper.SpaceNotificationMapper;
import java.time.Clock;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Organization notifications (#604). Only the organization's active OWNERs receive them and read
 * them. A maker ({@link #eventCreated}, {@link #memberJoined}, {@link #memberLeft}) is called
 * inside the transaction of the action it reports, so a rolled back action leaves no notification,
 * and it leaves out the person who did it. The names in the text are kept as they were when it
 * happened.
 */
@Component
public class SpaceNotifications {

  /** The unread count stops here; the screen shows "99+". */
  public static final int UNREAD_CAP = 100;

  public static final int LIMIT_DEFAULT = 30;
  public static final int LIMIT_MAX = 50;
  public static final int IDS_MAX = 50;

  private final SpaceNotificationMapper notifications;
  private final OperatorAccess access;
  private final Clock clock;

  public SpaceNotifications(
      SpaceNotificationMapper notifications, OperatorAccess access, Clock clock) {
    this.notifications = notifications;
    this.access = access;
    this.clock = clock;
  }

  /** A new event in the organization. {@code actorId} made it and is not told. */
  @Transactional(propagation = Propagation.MANDATORY)
  public void eventCreated(UUID spaceId, UUID actorId, UUID eventId, String eventName) {
    make(
        spaceId,
        actorId,
        new SpaceNotificationDraft(
            SpaceNotificationDraft.EVENT_CREATED,
            "EVENT",
            eventId,
            "새 행사가 만들어졌어요",
            eventName + " · " + name(actorId) + " 님"));
  }

  /** {@code userId} became an active member by accepting an invitation. */
  @Transactional(propagation = Propagation.MANDATORY)
  public void memberJoined(UUID spaceId, UUID userId) {
    make(
        spaceId,
        userId,
        new SpaceNotificationDraft(
            SpaceNotificationDraft.MEMBER_JOINED,
            "MEMBER",
            userId,
            "새 멤버가 들어왔어요",
            name(userId) + " 님이 초대를 수락했어요"));
  }

  /** {@code userId} left the organization. */
  @Transactional(propagation = Propagation.MANDATORY)
  public void memberLeft(UUID spaceId, UUID userId) {
    make(
        spaceId,
        userId,
        new SpaceNotificationDraft(
            SpaceNotificationDraft.MEMBER_LEFT,
            "MEMBER",
            userId,
            "멤버가 조직을 나갔어요",
            name(userId) + " 님"));
  }

  private void make(UUID spaceId, UUID exceptUserId, SpaceNotificationDraft draft) {
    notifications.insertForOwners(
        spaceId,
        exceptUserId,
        draft.kind(),
        draft.targetType(),
        draft.targetId(),
        draft.title(),
        draft.body(),
        clock.instant());
  }

  private String name(UUID userId) {
    String name = notifications.findDisplayName(userId);
    return name == null ? "" : name;
  }

  /** Unread count of the OWNER, up to {@link #UNREAD_CAP}. */
  @Transactional(readOnly = true)
  public int unreadCount(UUID userId, UUID spaceId) {
    requireOwner(userId, spaceId);
    return notifications.countUnread(spaceId, userId, UNREAD_CAP);
  }

  /** Newest first, {@code seq < before}. Reading does not mark anything read. */
  @Transactional(readOnly = true)
  public SpaceNotificationPage page(UUID userId, UUID spaceId, String before, String limit) {
    requireOwner(userId, spaceId);
    Long parsedBefore = null;
    if (before != null) {
      parsedBefore = number(before, "before");
      if (parsedBefore < 1) {
        throw invalid("before");
      }
    }
    int parsedLimit = LIMIT_DEFAULT;
    if (limit != null) {
      long value = number(limit, "limit");
      if (value < 1 || value > LIMIT_MAX) {
        throw invalid("limit");
      }
      parsedLimit = (int) value;
    }
    List<SpaceNotificationRow> rows =
        notifications.findPage(spaceId, userId, parsedBefore, parsedLimit + 1);
    boolean more = rows.size() > parsedLimit;
    List<SpaceNotification> items = new ArrayList<>();
    for (SpaceNotificationRow row : rows.subList(0, Math.min(rows.size(), parsedLimit))) {
      items.add(row.toItem());
    }
    Long nextBefore = more ? items.get(items.size() - 1).seq() : null;
    return new SpaceNotificationPage(
        items, notifications.countUnread(spaceId, userId, UNREAD_CAP), nextBefore);
  }

  /**
   * Marks the OWNER's own unread notifications read, by {@code ids} or up to {@code upToSeq}, and
   * returns the new unread count. Ids of other people change nothing and give the same answer.
   */
  @Transactional
  public int markRead(UUID userId, UUID spaceId, List<UUID> ids, Long upToSeq) {
    requireOwner(userId, spaceId);
    if (ids != null && (ids.isEmpty() || ids.size() > IDS_MAX)) {
      throw invalid("notificationIds");
    }
    notifications.markRead(spaceId, userId, ids, upToSeq, clock.instant());
    return notifications.countUnread(spaceId, userId, UNREAD_CAP);
  }

  private void requireOwner(UUID userId, UUID spaceId) {
    SpaceMembership membership = access.spaceMembership(userId, spaceId);
    switch (membership.kind()) {
      case ABSENT -> throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
      case ENDED -> throw new SceneException(ErrorCode.NOT_A_MEMBER);
      case ACTIVE -> {
        if (!SpaceMembership.OWNER.equals(membership.role())) {
          throw new SceneException(ErrorCode.FORBIDDEN);
        }
      }
    }
  }

  private static long number(String text, String field) {
    try {
      return Long.parseLong(text.strip());
    } catch (NumberFormatException e) {
      throw invalid(field);
    }
  }

  private static SceneException invalid(String field) {
    return new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", field));
  }
}
