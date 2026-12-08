package app.scene.event.task;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.permission.Permission;
import app.scene.common.permission.PermissionEvaluator;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.lifecycle.EventRow;
import app.scene.event.lifecycle.OperatorActor;
import app.scene.space.EventUserPermissionRepository;
import app.scene.space.EventUserRepository;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * DEC-062 task create, patch, and delete. Create, patch, and delete require effective {@code
 * TASK_WRITE}. The assignee exception on check, complete, and reopen does not apply. Version is not
 * checked here. A title-only or dates-only change does not increment it. A change to the set of
 * assignees (#834), and a real change to {@code CANCELLED}, increment it once. No audit action is
 * written. The task date range (#475) is checked here after merging a patch with the locked row.
 * People who become assignees get a {@link TaskAssignNotices} notification, except the actor.
 */
@Service
public class TaskCommandService {

  private static final String ARCHIVED = "ARCHIVED";
  private static final String CANCELLED = "CANCELLED";

  private final EventRepository events;
  private final TaskRepository tasks;
  private final TaskChecklistItemRepository items;
  private final EventUserRepository eventUsers;
  private final EventUserPermissionRepository permissions;
  private final TaskAssignNotices notices;

  public TaskCommandService(
      EventRepository events,
      TaskRepository tasks,
      TaskChecklistItemRepository items,
      EventUserRepository eventUsers,
      EventUserPermissionRepository permissions,
      TaskAssignNotices notices) {
    this.events = events;
    this.tasks = tasks;
    this.items = items;
    this.eventUsers = eventUsers;
    this.permissions = permissions;
    this.notices = notices;
  }

  @Transactional
  public UUID create(
      UUID spaceId,
      UUID eventId,
      String title,
      List<UUID> assigneeUserIds,
      LocalDate startDate,
      LocalDate dueDate,
      List<String> checklist,
      OperatorActor actor) {
    EventRow event = events.getForUpdate(spaceId, eventId);
    requireTaskWrite(spaceId, eventId, actor);
    requireWritable(event);
    List<UUID> assignees = sorted(assigneeUserIds);
    requireAssignees(spaceId, eventId, assignees);
    requireDateRange(startDate, dueDate);
    UUID id = UUID.randomUUID();
    if (tasks.insert(id, spaceId, eventId, title, startDate, dueDate) != 1) {
      throw new IllegalStateException("task insert did not write a row");
    }
    tasks.replaceAssignees(spaceId, eventId, id, assignees);
    items.insertAll(spaceId, eventId, id, checklist);
    notices.assigned(spaceId, eventId, id, title, List.of(), assignees, actor.userId());
    return id;
  }

  /**
   * Archive is judged before a same-value patch returns. Assignee locks are taken, in id order,
   * before the task lock so operator removal, which locks the operator and then the assigned tasks,
   * cannot deadlock with this write. The assignee list is a set: order and repeats do not matter.
   */
  @Transactional
  public void patch(UUID spaceId, UUID eventId, UUID taskId, TaskPatch patch, OperatorActor actor) {
    EventRow event = events.getForUpdate(spaceId, eventId);
    requireTaskWrite(spaceId, eventId, actor);
    requireWritable(event);
    List<UUID> requested = patch.assigneesPresent() ? sorted(patch.assigneeUserIds()) : null;
    if (requested != null) {
      requireAssignees(spaceId, eventId, requested);
    }
    TaskRow task = tasks.getForUpdate(spaceId, eventId, taskId);
    String nextTitle = patch.titlePresent() ? patch.title() : task.title();
    boolean titleChanged = patch.titlePresent() && !patch.title().equals(task.title());
    Set<UUID> current = new HashSet<>();
    for (TaskAssignee assignee : tasks.assignees(spaceId, eventId, taskId)) {
      current.add(assignee.userId());
    }
    boolean assigneeChanged = requested != null && !current.equals(new HashSet<>(requested));
    String nextStatus = task.status();
    boolean statusChanged = false;
    if (patch.statusPresent()
        && CANCELLED.equals(patch.status())
        && !CANCELLED.equals(task.status())) {
      nextStatus = CANCELLED;
      statusChanged = true;
    }
    LocalDate nextStart = patch.startDatePresent() ? patch.startDate() : task.startDate();
    LocalDate nextDue = patch.dueDatePresent() ? patch.dueDate() : task.dueDate();
    requireDateRange(nextStart, nextDue);
    boolean datesChanged =
        !Objects.equals(nextStart, task.startDate()) || !Objects.equals(nextDue, task.dueDate());
    if (!titleChanged && !assigneeChanged && !statusChanged && !datesChanged) {
      return;
    }
    // #695: a cancelled task is read-only. Only a same-value cancel (above) is a no-op.
    if (CANCELLED.equals(task.status())) {
      throw new SceneException(ErrorCode.INVALID_TASK_STATE, Map.of("reason", "TASK_CANCELLED"));
    }
    int versionDelta = assigneeChanged || statusChanged ? 1 : 0;
    if (tasks.updateFields(
            spaceId, eventId, taskId, nextTitle, nextStatus, nextStart, nextDue, versionDelta)
        != 1) {
      throw new IllegalStateException("task disappeared after it was locked");
    }
    if (assigneeChanged) {
      tasks.replaceAssignees(spaceId, eventId, taskId, requested);
      notices.assigned(spaceId, eventId, taskId, nextTitle, current, requested, actor.userId());
    }
  }

  @Transactional
  public void delete(UUID spaceId, UUID eventId, UUID taskId, OperatorActor actor) {
    EventRow event = events.getForUpdate(spaceId, eventId);
    TaskRow task = tasks.getForUpdate(spaceId, eventId, taskId);
    requireTaskWrite(spaceId, eventId, actor);
    requireWritable(event);
    items.deleteByTask(spaceId, eventId, task.id());
    if (tasks.delete(spaceId, eventId, taskId) != 1) {
      throw new IllegalStateException("task disappeared after it was locked");
    }
  }

  /** Reads role and {@code TASK_WRITE} in this transaction. The actor's role is not trusted. */
  private void requireTaskWrite(UUID spaceId, UUID eventId, OperatorActor actor) {
    Optional<String> role = eventUsers.findRole(spaceId, eventId, actor.userId());
    if (role.isEmpty()) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    boolean allowed =
        PermissionEvaluator.allows(
            Permission.TASK_WRITE,
            role.get(),
            eventUsers.existsAuthorityEnded(spaceId, eventId, actor.userId()),
            permissions
                .findEffect(spaceId, eventId, actor.userId(), Permission.TASK_WRITE.name())
                .orElse(null));
    if (!allowed) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
  }

  /** Locks each assignee's operator row in the given (id) order. One not on the event is a 400. */
  private void requireAssignees(UUID spaceId, UUID eventId, List<UUID> userIds) {
    for (UUID userId : userIds) {
      if (eventUsers.findRoleForUpdate(spaceId, eventId, userId).isEmpty()) {
        throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "assigneeUserIds"));
      }
    }
  }

  /** Distinct ids in a fixed order, so two writes lock operator rows the same way. */
  private static List<UUID> sorted(List<UUID> userIds) {
    return new ArrayList<>(new TreeSet<>(userIds == null ? List.of() : userIds));
  }

  /**
   * A start date needs a due date on or after it. A due date alone is a one-day task. The failing
   * field is {@code dueDate} in both cases, matching the {@code tasks_date_range} check.
   */
  static void requireDateRange(LocalDate startDate, LocalDate dueDate) {
    if (startDate == null) {
      return;
    }
    if (dueDate == null || startDate.isAfter(dueDate)) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "dueDate"));
    }
  }

  private static void requireWritable(EventRow event) {
    if (ARCHIVED.equals(event.lifecycleStatus())) {
      throw new SceneException(
          ErrorCode.EVENT_ARCHIVED, Map.of("eventStatus", event.lifecycleStatus()));
    }
  }
}
