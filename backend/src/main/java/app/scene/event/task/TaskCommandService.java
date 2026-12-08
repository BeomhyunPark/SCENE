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
import java.time.LocalTime;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * DEC-062 task create, patch, and delete. Create, patch, and delete require effective {@code
 * TASK_WRITE}. The assignee exception on check, complete, and reopen does not apply. Version is not
 * checked here. A title-only or dates-only change does not increment it. Assignee set or clear, and
 * a real change to {@code CANCELLED}, increment it once. No audit action is written. The task date
 * range (#475) and the optional times (#833) are checked here after merging a patch with the locked
 * row.
 */
@Service
public class TaskCommandService {

  private static final String ARCHIVED = "ARCHIVED";
  private static final String CANCELLED = "CANCELLED";
  static final int TIME_STEP_MINUTES = 10;

  private final EventRepository events;
  private final TaskRepository tasks;
  private final TaskChecklistItemRepository items;
  private final EventUserRepository eventUsers;
  private final EventUserPermissionRepository permissions;

  public TaskCommandService(
      EventRepository events,
      TaskRepository tasks,
      TaskChecklistItemRepository items,
      EventUserRepository eventUsers,
      EventUserPermissionRepository permissions) {
    this.events = events;
    this.tasks = tasks;
    this.items = items;
    this.eventUsers = eventUsers;
    this.permissions = permissions;
  }

  @Transactional
  public UUID create(
      UUID spaceId,
      UUID eventId,
      String title,
      UUID assigneeUserId,
      LocalDate startDate,
      LocalDate dueDate,
      LocalTime startTime,
      LocalTime dueTime,
      List<String> checklist,
      OperatorActor actor) {
    EventRow event = events.getForUpdate(spaceId, eventId);
    requireTaskWrite(spaceId, eventId, actor);
    requireWritable(event);
    if (assigneeUserId != null) {
      requireAssignee(spaceId, eventId, assigneeUserId);
    }
    requireSchedule(startDate, startTime, dueDate, dueTime);
    UUID id = UUID.randomUUID();
    if (tasks.insert(
            id, spaceId, eventId, title, assigneeUserId, startDate, dueDate, startTime, dueTime)
        != 1) {
      throw new IllegalStateException("task insert did not write a row");
    }
    items.insertAll(spaceId, eventId, id, checklist);
    return id;
  }

  /**
   * Archive is judged before a same-value patch returns. An assignee lock is taken before the task
   * lock so operator removal, which locks the operator and then the assigned tasks, cannot deadlock
   * with this write.
   */
  @Transactional
  public void patch(UUID spaceId, UUID eventId, UUID taskId, TaskPatch patch, OperatorActor actor) {
    EventRow event = events.getForUpdate(spaceId, eventId);
    requireTaskWrite(spaceId, eventId, actor);
    requireWritable(event);
    if (patch.assigneePresent() && patch.assigneeUserId() != null) {
      requireAssignee(spaceId, eventId, patch.assigneeUserId());
    }
    TaskRow task = tasks.getForUpdate(spaceId, eventId, taskId);
    String nextTitle = patch.titlePresent() ? patch.title() : task.title();
    boolean titleChanged = patch.titlePresent() && !patch.title().equals(task.title());
    UUID nextAssignee = patch.assigneePresent() ? patch.assigneeUserId() : task.assigneeUserId();
    boolean assigneeChanged =
        patch.assigneePresent() && !Objects.equals(nextAssignee, task.assigneeUserId());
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
    // A cleared date takes its time with it unless the patch names that time.
    LocalTime nextStartTime =
        patch.startTimePresent() ? patch.startTime() : nextStart == null ? null : task.startTime();
    LocalTime nextDueTime =
        patch.dueTimePresent() ? patch.dueTime() : nextDue == null ? null : task.dueTime();
    requireSchedule(nextStart, nextStartTime, nextDue, nextDueTime);
    boolean datesChanged =
        !Objects.equals(nextStart, task.startDate())
            || !Objects.equals(nextDue, task.dueDate())
            || !Objects.equals(nextStartTime, task.startTime())
            || !Objects.equals(nextDueTime, task.dueTime());
    if (!titleChanged && !assigneeChanged && !statusChanged && !datesChanged) {
      return;
    }
    // #695: a cancelled task is read-only. Only a same-value cancel (above) is a no-op.
    if (CANCELLED.equals(task.status())) {
      throw new SceneException(ErrorCode.INVALID_TASK_STATE, Map.of("reason", "TASK_CANCELLED"));
    }
    int versionDelta = assigneeChanged || statusChanged ? 1 : 0;
    if (tasks.updateFields(
            spaceId,
            eventId,
            taskId,
            nextTitle,
            nextAssignee,
            nextStatus,
            nextStart,
            nextDue,
            nextStartTime,
            nextDueTime,
            versionDelta)
        != 1) {
      throw new IllegalStateException("task disappeared after it was locked");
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

  private void requireAssignee(UUID spaceId, UUID eventId, UUID userId) {
    if (eventUsers.findRoleForUpdate(spaceId, eventId, userId).isEmpty()) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "assigneeUserId"));
    }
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

  /**
   * The date range first, then the times (#833). A time needs its date, sits on a 10-minute step,
   * and on one day the start time must not be after the due time. A missing time is all day, so a
   * start time alone or a due time alone never conflicts. Matches the {@code tasks_time_*} checks.
   */
  static void requireSchedule(
      LocalDate startDate, LocalTime startTime, LocalDate dueDate, LocalTime dueTime) {
    requireDateRange(startDate, dueDate);
    if (startTime != null && (startDate == null || !onStep(startTime))) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "startTime"));
    }
    if (dueTime != null && (dueDate == null || !onStep(dueTime))) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "dueTime"));
    }
    if (startTime != null
        && dueTime != null
        && startDate.equals(dueDate)
        && startTime.isAfter(dueTime)) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "dueTime"));
    }
  }

  /** Minutes 00, 10, 20, 30, 40, or 50 and no seconds. */
  static boolean onStep(LocalTime time) {
    return time.getMinute() % TIME_STEP_MINUTES == 0
        && time.getSecond() == 0
        && time.getNano() == 0;
  }

  private static void requireWritable(EventRow event) {
    if (ARCHIVED.equals(event.lifecycleStatus())) {
      throw new SceneException(
          ErrorCode.EVENT_ARCHIVED, Map.of("eventStatus", event.lifecycleStatus()));
    }
  }
}
