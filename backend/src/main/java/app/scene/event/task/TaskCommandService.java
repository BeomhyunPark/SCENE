package app.scene.event.task;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.permission.Permission;
import app.scene.common.permission.PermissionEvaluator;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.lifecycle.EventRow;
import app.scene.event.lifecycle.OperatorActor;
import app.scene.event.team.TeamScope;
import app.scene.space.EventUserPermissionRepository;
import app.scene.space.EventUserRepository;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * DEC-062 task create, patch, and delete. Create, patch, and delete require effective {@code
 * TASK_WRITE}. The assignee exception on check, complete, and reopen does not apply. Version is not
 * checked here. A title-only, dates-only, or star-only (#1138) change does not increment it. A
 * change to the set of assignees (#834), and a real change to {@code CANCELLED}, increment it once.
 * No audit action is written. The task date range (#475) is checked here after merging a patch with
 * the locked row. People who become assignees get a {@link TaskAssignNotices} notification, except
 * the actor.
 */
@Service
public class TaskCommandService {

  private static final String ARCHIVED = "ARCHIVED";
  private static final String CANCELLED = "CANCELLED";
  static final int TIME_STEP_MINUTES = 10;
  static final String PRIMARY = "primaryAssigneeUserId";
  static final String SECONDARIES = "secondaryAssigneeUserIds";

  private final EventRepository events;
  private final TaskRepository tasks;
  private final TaskChecklistItemRepository items;
  private final EventUserRepository eventUsers;
  private final EventUserPermissionRepository permissions;
  private final TaskAssignNotices notices;
  private final TeamScope teams;

  public TaskCommandService(
      EventRepository events,
      TaskRepository tasks,
      TaskChecklistItemRepository items,
      EventUserRepository eventUsers,
      EventUserPermissionRepository permissions,
      TaskAssignNotices notices,
      TeamScope teams) {
    this.teams = teams;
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
      UUID primaryAssigneeUserId,
      List<UUID> secondaryAssigneeUserIds,
      LocalDate startDate,
      LocalDate dueDate,
      LocalTime startTime,
      LocalTime dueTime,
      String description,
      boolean starred,
      List<String> checklist,
      UUID teamId,
      OperatorActor actor) {
    EventRow event = events.getForUpdate(spaceId, eventId);
    requireTaskWrite(spaceId, eventId, actor);
    requireWritable(event);
    UUID primary = primaryAssigneeUserId;
    List<UUID> secondaries = secondaries(primary, secondaryAssigneeUserIds);
    if (primary == null && !secondaries.isEmpty()) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", SECONDARIES));
    }
    requireAssignees(spaceId, eventId, primary, secondaries);
    requireTeamAssignees(spaceId, eventId, teamId, primary, secondaries);
    requireSchedule(startDate, startTime, dueDate, dueTime);
    UUID id = UUID.randomUUID();
    if (tasks.insert(
            id,
            spaceId,
            eventId,
            title,
            startDate,
            dueDate,
            startTime,
            dueTime,
            description,
            starred)
        != 1) {
      throw new IllegalStateException("task insert did not write a row");
    }
    if (teamId != null) {
      teams.setTaskTeam(spaceId, eventId, id, teamId);
    }
    tasks.replaceAssignees(spaceId, eventId, id, primary, secondaries);
    items.insertAll(spaceId, eventId, id, checklist);
    notices.assigned(
        spaceId, eventId, id, title, null, List.of(), primary, secondaries, actor.userId());
    return id;
  }

  /**
   * Archive is judged before a same-value patch returns. Assignee locks are taken, in id order,
   * before the task lock so operator removal, which locks the operator and then the assigned tasks,
   * cannot deadlock with this write. Secondaries are a set: order and repeats do not matter.
   * Clearing the primary clears the secondaries unless they are sent too; secondaries need a
   * primary (#834). A task whose primary left keeps its secondaries until the next assignee write.
   */
  @Transactional
  public void patch(UUID spaceId, UUID eventId, UUID taskId, TaskPatch patch, OperatorActor actor) {
    patch(spaceId, eventId, taskId, patch, false, null, actor);
  }

  /**
   * 팀 (#1273): with {@code teamSent}, the task moves to {@code teamId} (null: the 준비팀). Its
   * assignees must be in that team; a move without assignees in the patch keeps only those who are.
   */
  @Transactional
  public void patch(
      UUID spaceId,
      UUID eventId,
      UUID taskId,
      TaskPatch patch,
      boolean teamSent,
      UUID teamId,
      OperatorActor actor) {
    EventRow event = events.getForUpdate(spaceId, eventId);
    requireTaskWrite(spaceId, eventId, actor);
    requireWritable(event);
    boolean assigneesSent = patch.primaryPresent() || patch.secondariesPresent();
    if (assigneesSent) {
      requireAssignees(
          spaceId,
          eventId,
          patch.primaryPresent() ? patch.primaryAssigneeUserId() : null,
          patch.secondariesPresent() ? sorted(patch.secondaryAssigneeUserIds()) : List.of());
    }
    TaskRow task = tasks.getForUpdate(spaceId, eventId, taskId);
    String nextTitle = patch.titlePresent() ? patch.title() : task.title();
    boolean titleChanged = patch.titlePresent() && !patch.title().equals(task.title());
    UUID currentPrimary = null;
    List<UUID> currentSecondaries = new ArrayList<>();
    for (TaskAssignee assignee : tasks.assignees(spaceId, eventId, taskId)) {
      if (assignee.primary()) {
        currentPrimary = assignee.userId();
      } else {
        currentSecondaries.add(assignee.userId());
      }
    }
    UUID nextPrimary = patch.primaryPresent() ? patch.primaryAssigneeUserId() : currentPrimary;
    List<UUID> nextSecondaries = currentSecondaries;
    if (patch.secondariesPresent()) {
      nextSecondaries = patch.secondaryAssigneeUserIds();
    } else if (patch.primaryPresent() && nextPrimary == null) {
      nextSecondaries = List.of();
    }
    nextSecondaries = secondaries(nextPrimary, nextSecondaries);
    UUID currentTeam = teams.taskTeam(spaceId, eventId, taskId);
    UUID nextTeam = teamSent ? teamId : currentTeam;
    boolean teamChanged = !Objects.equals(currentTeam, nextTeam);
    if (teamChanged && !assigneesSent) {
      // Whoever is not in the new team leaves the task; a secondary left alone becomes nobody's.
      if (nextPrimary != null && !teams.sameTeam(spaceId, eventId, nextPrimary, nextTeam)) {
        nextPrimary = null;
      }
      List<UUID> kept = new ArrayList<>();
      for (UUID userId : nextSecondaries) {
        if (nextPrimary != null && teams.sameTeam(spaceId, eventId, userId, nextTeam)) {
          kept.add(userId);
        }
      }
      nextSecondaries = kept;
    }
    if (assigneesSent && nextPrimary == null && !nextSecondaries.isEmpty()) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", SECONDARIES));
    }
    if (assigneesSent || teamChanged) {
      requireTeamAssignees(spaceId, eventId, nextTeam, nextPrimary, nextSecondaries);
    }
    boolean assigneeChanged =
        (assigneesSent || teamChanged)
            && (!Objects.equals(nextPrimary, currentPrimary)
                || !new HashSet<>(nextSecondaries).equals(new HashSet<>(currentSecondaries)));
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
    // A cleared date takes its time with it unless the patch names that time (#833).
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
    String nextDescription = patch.descriptionPresent() ? patch.description() : task.description();
    boolean descriptionChanged = !Objects.equals(nextDescription, task.description());
    boolean nextStarred = patch.starredPresent() ? patch.starred() : task.starred();
    boolean starChanged = nextStarred != task.starred();
    if (!titleChanged
        && !assigneeChanged
        && !teamChanged
        && !statusChanged
        && !datesChanged
        && !descriptionChanged
        && !starChanged) {
      return;
    }
    // #695: a cancelled task is read-only. Only a same-value cancel (above) is a no-op.
    if (CANCELLED.equals(task.status())) {
      throw new SceneException(ErrorCode.INVALID_TASK_STATE, Map.of("reason", "TASK_CANCELLED"));
    }
    int versionDelta = assigneeChanged || statusChanged || teamChanged ? 1 : 0;
    if (tasks.updateFields(
            spaceId,
            eventId,
            taskId,
            nextTitle,
            nextStatus,
            nextStart,
            nextDue,
            nextStartTime,
            nextDueTime,
            nextDescription,
            nextStarred,
            versionDelta)
        != 1) {
      throw new IllegalStateException("task disappeared after it was locked");
    }
    if (teamChanged) {
      teams.setTaskTeam(spaceId, eventId, taskId, nextTeam);
    }
    if (assigneeChanged) {
      tasks.replaceAssignees(spaceId, eventId, taskId, nextPrimary, nextSecondaries);
      notices.assigned(
          spaceId,
          eventId,
          taskId,
          nextTitle,
          currentPrimary,
          currentSecondaries,
          nextPrimary,
          nextSecondaries,
          actor.userId());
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

  /**
   * Locks the operator row of every named assignee, in id order. One not on the event is a 400 on
   * its field.
   */
  private void requireAssignees(UUID spaceId, UUID eventId, UUID primary, List<UUID> secondaries) {
    TreeMap<UUID, String> fields = new TreeMap<>();
    for (UUID userId : secondaries) {
      fields.put(userId, SECONDARIES);
    }
    if (primary != null) {
      fields.put(primary, PRIMARY);
    }
    for (Map.Entry<UUID, String> one : fields.entrySet()) {
      if (eventUsers.findRoleForUpdate(spaceId, eventId, one.getKey()).isEmpty()) {
        throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", one.getValue()));
      }
    }
  }

  /** 팀 (#1273): a task's assignees are operators of its team, the 준비팀 for a 준비팀 task. */
  private void requireTeamAssignees(
      UUID spaceId, UUID eventId, UUID teamId, UUID primary, List<UUID> secondaries) {
    if (primary != null && !teams.sameTeam(spaceId, eventId, primary, teamId)) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", PRIMARY));
    }
    for (UUID userId : secondaries) {
      if (!teams.sameTeam(spaceId, eventId, userId, teamId)) {
        throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", SECONDARIES));
      }
    }
  }

  /**
   * Distinct secondaries in id order, without the primary. Secondaries without a primary are a 400
   * on create; patch checks that after merging.
   */
  private static List<UUID> secondaries(UUID primary, List<UUID> userIds) {
    List<UUID> out = sorted(userIds);
    out.remove(primary);
    return out;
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
