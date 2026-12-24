package app.scene.event.task;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.mybatis.PageParam;
import app.scene.common.web.PageRequest;
import app.scene.event.task.mapper.TaskMapper;
import app.scene.event.task.mapper.TaskQueryMapper;
import app.scene.event.task.param.OpenTaskQuery;
import app.scene.event.task.param.TaskCompleteUpdate;
import app.scene.event.task.param.TaskFieldUpdate;
import app.scene.event.task.param.TaskInsert;
import app.scene.event.task.param.TaskKey;
import app.scene.event.task.param.TaskListQuery;
import app.scene.event.task.param.TaskReopenUpdate;
import app.scene.event.task.param.TaskStatusUpdate;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

@Component
public class TaskRepository {

  /** The task section confirms no sort field, so the list order is not client text. */
  static final String LIST_ORDER = "t.id ASC";

  private static final String DONE = "DONE";
  private static final String DOING = "DOING";
  private static final List<String> OPEN = List.of("TODO", "DOING");

  private final TaskMapper tasks;
  private final TaskQueryMapper queries;

  public TaskRepository(TaskMapper tasks, TaskQueryMapper queries) {
    this.tasks = tasks;
    this.queries = queries;
  }

  public Optional<TaskRow> find(UUID spaceId, UUID eventId, UUID taskId) {
    return Optional.ofNullable(queries.find(TaskKey.of(spaceId, eventId, taskId)));
  }

  public Optional<TaskRow> findForUpdate(UUID spaceId, UUID eventId, UUID taskId) {
    return Optional.ofNullable(queries.findForUpdate(TaskKey.of(spaceId, eventId, taskId)));
  }

  public TaskRow getForUpdate(UUID spaceId, UUID eventId, UUID taskId) {
    return findForUpdate(spaceId, eventId, taskId)
        .orElseThrow(() -> new SceneException(ErrorCode.RESOURCE_NOT_FOUND));
  }

  public int countOpen(UUID spaceId, UUID eventId) {
    return queries.countOpen(OpenTaskQuery.of(spaceId, eventId, OPEN));
  }

  /**
   * Open tasks ({@code TODO}·{@code DOING}) due on or before {@code until}, split into those due
   * before {@code today} and the rest: the ones {@code userId} is assigned to, and with {@code
   * withUnassigned} also the ones nobody is assigned to (지금 할 일, #1187).
   */
  public DueTaskCounts countDue(
      UUID spaceId,
      UUID eventId,
      UUID userId,
      UUID teamId,
      boolean withUnassigned,
      LocalDate today,
      LocalDate until) {
    return queries.countDue(spaceId, eventId, userId, teamId, withUnassigned, today, until, OPEN);
  }

  /** The tasks {@link #countDue} counts, earliest due first, at most {@code limit} (DEC-163). */
  public List<DueTask> listDue(
      UUID spaceId,
      UUID eventId,
      UUID userId,
      UUID teamId,
      boolean withUnassigned,
      LocalDate until,
      int limit) {
    return queries.findDue(spaceId, eventId, userId, teamId, withUnassigned, until, OPEN, limit);
  }

  /** 팀 (#1273): one team's tasks; {@code teamId} null is the 준비팀's. */
  public long count(UUID spaceId, UUID eventId, UUID teamId) {
    return queries.countByTeam(spaceId, eventId, teamId);
  }

  /** 팀 (#1273): one team's tasks; {@code teamId} null is the 준비팀's. */
  public List<TaskListRow> list(UUID spaceId, UUID eventId, UUID teamId, PageRequest request) {
    long offset = request.offset();
    if (offset > Integer.MAX_VALUE) {
      throw new IllegalArgumentException("page offset does not fit an int");
    }
    return queries.findPage(
        TaskListQuery.of(
            spaceId, eventId, teamId, PageParam.of((int) offset, request.size(), LIST_ORDER)));
  }

  @Transactional
  public int insert(
      UUID id,
      UUID spaceId,
      UUID eventId,
      String title,
      LocalDate startDate,
      LocalDate dueDate,
      LocalTime startTime,
      LocalTime dueTime,
      String description,
      boolean starred) {
    return tasks.insert(
        TaskInsert.of(
            id,
            spaceId,
            eventId,
            title,
            startDate,
            dueDate,
            startTime,
            dueTime,
            description,
            starred));
  }

  /** Assignees of one task by name (#834). Empty when nobody is assigned. */
  public List<TaskAssignee> assignees(UUID spaceId, UUID eventId, UUID taskId) {
    return assignees(spaceId, eventId, List.of(taskId)).getOrDefault(taskId, List.of());
  }

  /** Assignees of each given task by name, in one statement. A task nobody has is missing. */
  public Map<UUID, List<TaskAssignee>> assignees(
      UUID spaceId, UUID eventId, Collection<UUID> taskIds) {
    if (taskIds.isEmpty()) {
      return Map.of();
    }
    Map<UUID, List<TaskAssignee>> out = new HashMap<>();
    for (TaskAssigneeRow row : queries.findAssignees(spaceId, eventId, taskIds)) {
      out.computeIfAbsent(row.taskId(), key -> new ArrayList<>())
          .add(new TaskAssignee(row.userId(), row.displayName(), row.primary()));
    }
    return out;
  }

  /** Whether the person is one of the task's assignees (the check/complete/reopen exception). */
  public boolean isAssignee(UUID spaceId, UUID eventId, UUID taskId, UUID userId) {
    for (TaskAssignee assignee : assignees(spaceId, eventId, taskId)) {
      if (assignee.userId().equals(userId)) {
        return true;
      }
    }
    return false;
  }

  /**
   * Replaces the task's assignees: {@code primary} (may be null) and {@code secondaries}, which has
   * no duplicates and does not hold the primary.
   */
  @Transactional
  public void replaceAssignees(
      UUID spaceId, UUID eventId, UUID taskId, UUID primary, List<UUID> secondaries) {
    tasks.deleteAssignees(TaskKey.of(spaceId, eventId, taskId));
    if (primary != null) {
      tasks.insertAssignees(spaceId, eventId, taskId, List.of(primary), true);
    }
    if (!secondaries.isEmpty()) {
      tasks.insertAssignees(spaceId, eventId, taskId, secondaries, false);
    }
  }

  @Transactional
  public int updateFields(
      UUID spaceId,
      UUID eventId,
      UUID taskId,
      String title,
      String status,
      LocalDate startDate,
      LocalDate dueDate,
      LocalTime startTime,
      LocalTime dueTime,
      String description,
      boolean starred,
      int versionDelta) {
    return tasks.updateFields(
        TaskFieldUpdate.of(
            spaceId,
            eventId,
            taskId,
            title,
            status,
            startDate,
            dueDate,
            startTime,
            dueTime,
            description,
            starred,
            versionDelta));
  }

  @Transactional
  public int delete(UUID spaceId, UUID eventId, UUID taskId) {
    tasks.deleteAssignees(TaskKey.of(spaceId, eventId, taskId));
    return tasks.delete(TaskKey.of(spaceId, eventId, taskId));
  }

  @Transactional
  public int updateStatus(UUID spaceId, UUID eventId, UUID taskId, String status) {
    return tasks.updateStatus(TaskStatusUpdate.of(spaceId, eventId, taskId, status));
  }

  @Transactional
  public int updateCompleted(
      UUID spaceId,
      UUID eventId,
      UUID taskId,
      int version,
      UUID completedByUserId,
      Instant completedAt) {
    return tasks.updateCompleted(
        TaskCompleteUpdate.of(
            spaceId, eventId, taskId, version, completedByUserId, completedAt, DONE, OPEN));
  }

  @Transactional
  public int updateReopened(UUID spaceId, UUID eventId, UUID taskId, int version) {
    return tasks.updateReopened(
        TaskReopenUpdate.of(spaceId, eventId, taskId, version, DOING, DONE));
  }
}
