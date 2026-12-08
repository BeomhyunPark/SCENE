package app.scene.event.task;

import app.scene.event.notification.NotificationDraft;
import app.scene.event.notification.Notifications;
import app.scene.identity.OperatorAccountRepository;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * "…님이 나를 담당자로 지정했어요" in the event's operator notifications (#834, DEC-080 §7). Made in the task
 * write's transaction, only for people who were not assignees before, and never for the person who
 * did it. No push and no email. The body is the task title; the list shows the time.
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

  /**
   * Notifies everyone in {@code next} who is not in {@code before} and is not {@code actorUserId}.
   * Returns rows made.
   */
  @Transactional(propagation = Propagation.MANDATORY)
  public int assigned(
      UUID spaceId,
      UUID eventId,
      UUID taskId,
      String taskTitle,
      Collection<UUID> before,
      Collection<UUID> next,
      UUID actorUserId) {
    List<UUID> added = new ArrayList<>();
    for (UUID userId : next) {
      if (!before.contains(userId) && !userId.equals(actorUserId)) {
        added.add(userId);
      }
    }
    if (added.isEmpty()) {
      return 0;
    }
    String name = accounts.findById(actorUserId).map(account -> account.displayName()).orElse(null);
    String who = name == null || name.isBlank() ? "운영자" : name.strip();
    return notifications.toOperators(
        spaceId,
        eventId,
        added,
        new NotificationDraft(
            ASSIGNED, TARGET, taskId, who + "님이 나를 담당자로 지정했어요", taskTitle, false));
  }
}
