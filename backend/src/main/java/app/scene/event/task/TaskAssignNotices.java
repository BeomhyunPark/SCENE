package app.scene.event.task;

import app.scene.event.notification.NotificationDraft;
import app.scene.event.notification.Notifications;
import app.scene.identity.OperatorAccountRepository;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * "…님이 나를 주 담당자로 지정했어요" / "…부담당자로 지정했어요" in the event's operator notifications (#834, DEC-080 §7).
 * Made in the task write's transaction, never for the person who did it. The new primary is told,
 * also when they were a secondary before. A new secondary is told only when they were no assignee
 * before (a primary moved down to secondary is not). No push and no email. The body is the task
 * title; the list shows the time.
 */
@Component
public class TaskAssignNotices {

  public static final String ASSIGNED = "TASK_ASSIGNED";
  public static final String TARGET = "TASK";

  private final Notifications notifications;
  private final OperatorAccountRepository accounts;

  public TaskAssignNotices(Notifications notifications, OperatorAccountRepository accounts) {
    this.notifications = notifications;
    this.accounts = accounts;
  }

  /** Returns rows made. {@code beforePrimary} and {@code nextPrimary} may be null. */
  @Transactional(propagation = Propagation.MANDATORY)
  public int assigned(
      UUID spaceId,
      UUID eventId,
      UUID taskId,
      String taskTitle,
      UUID beforePrimary,
      Collection<UUID> beforeSecondaries,
      UUID nextPrimary,
      Collection<UUID> nextSecondaries,
      UUID actorUserId) {
    boolean primaryNew =
        nextPrimary != null
            && !nextPrimary.equals(beforePrimary)
            && !nextPrimary.equals(actorUserId);
    List<UUID> secondaryNew = new ArrayList<>();
    for (UUID userId : nextSecondaries) {
      if (!beforeSecondaries.contains(userId)
          && !Objects.equals(userId, beforePrimary)
          && !userId.equals(actorUserId)) {
        secondaryNew.add(userId);
      }
    }
    if (!primaryNew && secondaryNew.isEmpty()) {
      return 0;
    }
    String name = accounts.findById(actorUserId).map(account -> account.displayName()).orElse(null);
    String who = name == null || name.isBlank() ? "운영자" : name.strip();
    int made = 0;
    if (primaryNew) {
      made +=
          send(
              spaceId,
              eventId,
              List.of(nextPrimary),
              taskId,
              who + "님이 나를 주 담당자로 지정했어요",
              taskTitle);
    }
    if (!secondaryNew.isEmpty()) {
      made += send(spaceId, eventId, secondaryNew, taskId, who + "님이 나를 부담당자로 지정했어요", taskTitle);
    }
    return made;
  }

  private int send(
      UUID spaceId, UUID eventId, List<UUID> to, UUID taskId, String title, String body) {
    return notifications.toOperators(
        spaceId, eventId, to, new NotificationDraft(ASSIGNED, TARGET, taskId, title, body, false));
  }
}
