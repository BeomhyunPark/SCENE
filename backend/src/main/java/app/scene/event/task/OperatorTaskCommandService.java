package app.scene.event.task;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.permission.Permission;
import app.scene.common.permission.PermissionEvaluator;
import app.scene.common.web.ItemPage;
import app.scene.common.web.PageRequest;
import app.scene.common.web.Sorts;
import app.scene.event.lifecycle.EventAccessGate;
import app.scene.event.lifecycle.OperatorActor;
import app.scene.event.team.TeamScope;
import app.scene.event.team.TeamService;
import app.scene.identity.OperatorAccountRepository;
import app.scene.space.EventUserPermissionRepository;
import app.scene.space.EventUserRepository;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;

/**
 * Task command HTTP on {@link TaskCommandService}. This class resolves the event and shapes the
 * response. It does not insert, patch, or delete on its own. A 409 body is read after the command
 * transaction rolls back, so these methods stay non-transactional. {@code Idempotency-Key} is not
 * read. List filters {@code assignee} and {@code status} are proposals and are not applied.
 */
@Service
public class OperatorTaskCommandService {

  private static final int TITLE_MAX = 200;
  static final int DESCRIPTION_MAX = 2000;
  private static final int LABEL_MAX = TaskProgressService.LABEL_MAX;
  private static final int CHECKLIST_MAX = TaskProgressService.CHECKLIST_MAX;
  private static final int ASSIGNEE_MAX = 20;
  private static final String CANCELLED = "CANCELLED";
  private static final String PRIMARY = TaskCommandService.PRIMARY;
  private static final String SECONDARIES = TaskCommandService.SECONDARIES;

  private final EventAccessGate gate;
  private final TaskCommandService commands;
  private final TaskRepository tasks;
  private final TaskChecklistItemRepository items;
  private final EventUserRepository eventUsers;
  private final EventUserPermissionRepository permissions;
  private final OperatorAccountRepository accounts;
  private final TeamScope teams;

  public OperatorTaskCommandService(
      EventAccessGate gate,
      TaskCommandService commands,
      TaskRepository tasks,
      TaskChecklistItemRepository items,
      EventUserRepository eventUsers,
      EventUserPermissionRepository permissions,
      OperatorAccountRepository accounts,
      TeamScope teams) {
    this.teams = teams;
    this.gate = gate;
    this.commands = commands;
    this.tasks = tasks;
    this.items = items;
    this.eventUsers = eventUsers;
    this.permissions = permissions;
    this.accounts = accounts;
  }

  public ItemPage<TaskListItem> list(
      UUID actorId, UUID eventId, Integer page, Integer size, List<String> sort) {
    return list(actorId, eventId, page, size, sort, null);
  }

  /**
   * 팀 (#1273): the 준비팀's tasks, or with {@code team} one team's. A team STAFF always reads their
   * own team's, whatever {@code team} says.
   */
  public ItemPage<TaskListItem> list(
      UUID actorId, UUID eventId, Integer page, Integer size, List<String> sort, UUID team) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!mayRead(opened, actorId)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    PageRequest request = PageRequest.of(page, size);
    Sorts.parse(sort, Set.of());
    UUID spaceId = opened.location().spaceId();
    UUID reader = teams.memberTeam(spaceId, eventId, actorId);
    UUID scope = reader != null ? reader : teams.requireTeam(spaceId, eventId, team);
    long total = tasks.count(spaceId, eventId, scope);
    List<TaskListRow> rows = tasks.list(spaceId, eventId, scope, request);
    List<UUID> ids = new ArrayList<>();
    for (TaskListRow row : rows) {
      ids.add(row.taskId());
    }
    Map<UUID, List<TaskAssignee>> assignees = tasks.assignees(spaceId, eventId, ids);
    List<TaskListItem> items = new ArrayList<>();
    for (TaskListRow row : rows) {
      items.add(
          new TaskListItem(
              row.taskId(),
              row.title(),
              row.status(),
              assignees.getOrDefault(row.taskId(), List.of()),
              new TaskListItem.Checklist(row.done(), row.total()),
              row.version(),
              row.startDate(),
              row.dueDate(),
              row.startTime(),
              row.dueTime(),
              row.starred()));
    }
    return ItemPage.of(items, request, total);
  }

  public TaskCommandResponse detail(UUID actorId, UUID eventId, UUID taskId) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    UUID spaceId = opened.location().spaceId();
    if (tasks.find(spaceId, eventId, taskId).isEmpty()) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    teams.requireSees(spaceId, eventId, taskId, actorId);
    if (!mayRead(opened, actorId)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    return required(spaceId, eventId, taskId, gate.actor(actorId, opened));
  }

  public TaskCommandResponse create(UUID actorId, UUID eventId, JsonNode body) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    requireTaskWrite(opened, actorId);
    ParsedCreate parsed = parseCreate(body);
    TaskCommandService.requireSchedule(
        parsed.startDate(), parsed.startTime(), parsed.dueDate(), parsed.dueTime());
    UUID spaceId = opened.location().spaceId();
    requireAssignees(
        spaceId, eventId, parsed.primaryAssigneeUserId(), parsed.secondaryAssigneeUserIds());
    UUID teamId = createTeam(spaceId, eventId, actorId, body);
    OperatorActor actor = gate.actor(actorId, opened);
    UUID taskId;
    try {
      taskId =
          commands.create(
              spaceId,
              eventId,
              parsed.title(),
              parsed.primaryAssigneeUserId(),
              parsed.secondaryAssigneeUserIds(),
              parsed.startDate(),
              parsed.dueDate(),
              parsed.startTime(),
              parsed.dueTime(),
              parsed.description(),
              parsed.starred(),
              parsed.checklist(),
              teamId,
              actor);
    } catch (SceneException exception) {
      throw attachTask(exception, spaceId, eventId, null, actor);
    } catch (DataIntegrityViolationException exception) {
      throw assigneeConstraint(exception);
    }
    return required(spaceId, eventId, taskId, actor);
  }

  public TaskCommandResponse patch(UUID actorId, UUID eventId, UUID taskId, JsonNode body) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    UUID spaceId = opened.location().spaceId();
    if (tasks.find(spaceId, eventId, taskId).isEmpty()) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    teams.requireSees(spaceId, eventId, taskId, actorId);
    requireTaskWrite(opened, actorId);
    TaskPatch patch = parsePatch(body);
    requireAssignees(
        spaceId,
        eventId,
        patch.primaryPresent() ? patch.primaryAssigneeUserId() : null,
        patch.secondariesPresent() ? patch.secondaryAssigneeUserIds() : List.of());
    // 팀 (#1273): only the 준비팀 moves a task between teams.
    boolean teamSent =
        body != null
            && body.isObject()
            && body.has(TeamScope.TEAM_FIELD)
            && teams.memberTeam(spaceId, eventId, actorId) == null;
    UUID teamId =
        teamSent ? teams.requireTeam(spaceId, eventId, TeamService.optionalTeam(body)) : null;
    OperatorActor actor = gate.actor(actorId, opened);
    try {
      commands.patch(spaceId, eventId, taskId, patch, teamSent, teamId, actor);
    } catch (SceneException exception) {
      throw attachTask(exception, spaceId, eventId, taskId, actor);
    } catch (DataIntegrityViolationException exception) {
      throw assigneeConstraint(exception);
    }
    return required(spaceId, eventId, taskId, actor);
  }

  public void delete(UUID actorId, UUID eventId, UUID taskId) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    UUID spaceId = opened.location().spaceId();
    if (tasks.find(spaceId, eventId, taskId).isEmpty()) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    teams.requireSees(spaceId, eventId, taskId, actorId);
    requireTaskWrite(opened, actorId);
    OperatorActor actor = gate.actor(actorId, opened);
    try {
      commands.delete(spaceId, eventId, taskId, actor);
    } catch (SceneException exception) {
      throw attachTask(exception, spaceId, eventId, taskId, actor);
    }
  }

  /**
   * Whether the operator may write tasks of this event (DEC-100 suggestions): 404 when the event is
   * not theirs, 403 without {@code TASK_WRITE}. Returns the space id. Nothing is locked or written.
   */
  public UUID openForTaskWrite(UUID actorId, UUID eventId) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    requireTaskWrite(opened, actorId);
    // 팀 (#1273): suggestions plan the 준비팀's work, which a team does not see.
    if (teams.memberTeam(opened.location().spaceId(), eventId, actorId) != null) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    return opened.location().spaceId();
  }

  /**
   * #1459: the task still being written on the create screen, judged as {@link #create} would: 404
   * event, 403 without {@code TASK_WRITE}, 400 on a field, 409 archived. A team STAFF's is their
   * team's. Nothing is locked or written.
   */
  public TaskDraft openDraft(UUID actorId, UUID eventId, JsonNode body) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    requireTaskWrite(opened, actorId);
    ParsedCreate parsed = parseCreate(body);
    UUID spaceId = opened.location().spaceId();
    UUID teamId = createTeam(spaceId, eventId, actorId, body);
    String status = opened.location().lifecycleStatus();
    if ("ARCHIVED".equals(status)) {
      throw new SceneException(ErrorCode.EVENT_ARCHIVED, Map.of("eventStatus", status));
    }
    return new TaskDraft(spaceId, teamId, parsed.title(), parsed.description(), parsed.checklist());
  }

  /** {@code teamId} null is the 준비팀, {@code description} null is none. */
  public record TaskDraft(
      UUID spaceId, UUID teamId, String title, String description, List<String> checklist) {}

  /** 팀 (#1273): a team STAFF's task is their team's; the 준비팀 picks a team or none. */
  private UUID createTeam(UUID spaceId, UUID eventId, UUID actorId, JsonNode body) {
    UUID reader = teams.memberTeam(spaceId, eventId, actorId);
    return reader != null
        ? reader
        : teams.requireTeam(spaceId, eventId, TeamService.optionalTeam(body));
  }

  /**
   * Effective {@code EVENT_READ}, or an active space membership whose role is OWNER or ADMIN. This
   * does not widen lifecycle reads, which allow a space owner only.
   */
  private boolean mayRead(EventAccessGate.Opened opened, UUID actorId) {
    UUID spaceId = opened.location().spaceId();
    UUID eventId = opened.location().id();
    if (opened.eventRole() != null) {
      String effect =
          permissions
              .findEffect(spaceId, eventId, actorId, Permission.EVENT_READ.name())
              .orElse(null);
      if (PermissionEvaluator.allows(
          Permission.EVENT_READ, opened.eventRole(), opened.authorityEnded(), effect)) {
        return true;
      }
    }
    return opened.membership().seesEveryEvent();
  }

  private void requireTaskWrite(EventAccessGate.Opened opened, UUID actorId) {
    UUID spaceId = opened.location().spaceId();
    UUID eventId = opened.location().id();
    String effect =
        permissions
            .findEffect(spaceId, eventId, actorId, Permission.TASK_WRITE.name())
            .orElse(null);
    boolean allowed =
        opened.eventRole() != null
            && PermissionEvaluator.allows(
                Permission.TASK_WRITE, opened.eventRole(), opened.authorityEnded(), effect);
    if (!allowed) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
  }

  private void requireAssignees(UUID spaceId, UUID eventId, UUID primary, List<UUID> secondaries) {
    if (primary != null && eventUsers.findRole(spaceId, eventId, primary).isEmpty()) {
      throw field(PRIMARY);
    }
    for (UUID userId : secondaries) {
      if (eventUsers.findRole(spaceId, eventId, userId).isEmpty()) {
        throw field(SECONDARIES);
      }
    }
  }

  private TaskCommandResponse required(
      UUID spaceId, UUID eventId, UUID taskId, OperatorActor actor) {
    return view(spaceId, eventId, taskId, actor)
        .map(CommandView::response)
        .orElseThrow(() -> new IllegalStateException("task disappeared after it was written"));
  }

  /**
   * Attaches the current task to a 409. The embedded task matches the progress 409 shape: no {@code
   * title}, no {@code outcome}. A create that fails before a row exists leaves {@code task} off and
   * keeps {@code eventStatus}.
   */
  private SceneException attachTask(
      SceneException exception, UUID spaceId, UUID eventId, UUID taskId, OperatorActor actor) {
    ErrorCode code = exception.code();
    if (code != ErrorCode.EVENT_ARCHIVED
        && code != ErrorCode.TASK_VERSION_CONFLICT
        && code != ErrorCode.INVALID_TASK_STATE) {
      return exception;
    }
    Map<String, Object> details = new LinkedHashMap<>(exception.details());
    if (taskId == null) {
      return new SceneException(code, details);
    }
    Optional<CommandView> state = view(spaceId, eventId, taskId, actor);
    if (state.isEmpty()) {
      return new SceneException(code, details);
    }
    if (code == ErrorCode.EVENT_ARCHIVED) {
      details.putIfAbsent("eventStatus", state.get().lifecycleStatus());
    }
    details.put("task", taskMap(state.get().response()));
    return new SceneException(code, details);
  }

  private Optional<CommandView> view(UUID spaceId, UUID eventId, UUID taskId, OperatorActor actor) {
    Optional<TaskRow> found = tasks.find(spaceId, eventId, taskId);
    if (found.isEmpty()) {
      return Optional.empty();
    }
    TaskRow task = found.get();
    TaskStateResponse.Checklist checklist = checklist(spaceId, eventId, taskId);
    List<TaskAssignee> assignees = tasks.assignees(spaceId, eventId, taskId);
    boolean canWrite = canWrite(spaceId, eventId, assignees, actor);
    TaskCommandResponse response =
        new TaskCommandResponse(
            task.id(),
            task.title(),
            task.status(),
            task.version(),
            checklist,
            assignees,
            task.completedByUserId(),
            displayName(task.completedByUserId()),
            task.completedAt(),
            actions(task, checklist, canWrite),
            null,
            task.startDate(),
            task.dueDate(),
            task.startTime(),
            task.dueTime(),
            task.description(),
            task.starred(),
            teams.taskTeam(spaceId, eventId, taskId));
    return Optional.of(new CommandView(response, task.lifecycleStatus()));
  }

  private TaskStateResponse.Checklist checklist(UUID spaceId, UUID eventId, UUID taskId) {
    List<ChecklistItemRow> rows = items.findAll(spaceId, eventId, taskId);
    int done = 0;
    List<TaskStateResponse.Item> views = new ArrayList<>();
    for (ChecklistItemRow row : rows) {
      if (row.checked()) {
        done++;
      }
      views.add(
          new TaskStateResponse.Item(
              row.id(),
              row.label(),
              row.position(),
              row.checked(),
              row.checkedByUserId(),
              row.checkedByDisplayName(),
              row.checkedAt()));
    }
    return new TaskStateResponse.Checklist(done, rows.size(), views);
  }

  private boolean canWrite(
      UUID spaceId, UUID eventId, List<TaskAssignee> assignees, OperatorActor actor) {
    Optional<String> role = eventUsers.findRole(spaceId, eventId, actor.userId());
    if (role.isEmpty()) {
      return false;
    }
    boolean assignee = false;
    for (TaskAssignee one : assignees) {
      assignee |= actor.userId().equals(one.userId());
    }
    boolean taskWrite =
        PermissionEvaluator.allows(
            Permission.TASK_WRITE,
            role.get(),
            eventUsers.existsAuthorityEnded(spaceId, eventId, actor.userId()),
            permissions
                .findEffect(spaceId, eventId, actor.userId(), Permission.TASK_WRITE.name())
                .orElse(null));
    return assignee || taskWrite;
  }

  /**
   * One reason for the disabled actions. Archived, cancelled, and done block before an incomplete
   * checklist. A caller who cannot write sees {@code FORBIDDEN}.
   */
  private static TaskStateResponse.Actions actions(
      TaskRow task, TaskStateResponse.Checklist checklist, boolean canWrite) {
    boolean archived = "ARCHIVED".equals(task.lifecycleStatus());
    boolean cancelled = CANCELLED.equals(task.status());
    boolean done = "DONE".equals(task.status());
    boolean complete = checklist.done() == checklist.total();
    boolean canCheck = canWrite && !archived && !cancelled && !done;
    boolean canComplete = canCheck && complete;
    boolean canReopen = canWrite && !archived && done;
    String blocked;
    if (!canWrite) {
      blocked = "FORBIDDEN";
    } else if (archived) {
      blocked = "EVENT_ARCHIVED";
    } else if (cancelled) {
      blocked = "TASK_CANCELLED";
    } else if (done) {
      blocked = "TASK_DONE";
    } else if (!complete) {
      blocked = "CHECKLIST_INCOMPLETE";
    } else {
      blocked = null;
    }
    return new TaskStateResponse.Actions(canCheck, canComplete, canReopen, blocked);
  }

  private String displayName(UUID userId) {
    if (userId == null) {
      return null;
    }
    return accounts.findById(userId).map(account -> account.displayName()).orElse(null);
  }

  /** Progress 409 task. {@code title} and {@code outcome} are omitted. */
  private static Map<String, Object> taskMap(TaskCommandResponse state) {
    List<Map<String, Object>> itemMaps = new ArrayList<>();
    for (TaskStateResponse.Item item : state.checklist().items()) {
      Map<String, Object> one = new LinkedHashMap<>();
      one.put("itemId", item.itemId());
      one.put("label", item.label());
      one.put("position", item.position());
      one.put("checked", item.checked());
      one.put("checkedByUserId", item.checkedByUserId());
      one.put("checkedByDisplayName", item.checkedByDisplayName());
      one.put("checkedAt", item.checkedAt());
      itemMaps.add(one);
    }
    Map<String, Object> checklist = new LinkedHashMap<>();
    checklist.put("done", state.checklist().done());
    checklist.put("total", state.checklist().total());
    checklist.put("items", itemMaps);
    Map<String, Object> actions = new LinkedHashMap<>();
    actions.put("canCheck", state.actions().canCheck());
    actions.put("canComplete", state.actions().canComplete());
    actions.put("canReopen", state.actions().canReopen());
    actions.put("blockedReason", state.actions().blockedReason());
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("taskId", state.taskId());
    body.put("status", state.status());
    body.put("version", state.version());
    body.put("checklist", checklist);
    body.put("assignees", assigneeMaps(state.assignees()));
    body.put("completedByUserId", state.completedByUserId());
    body.put("completedByDisplayName", state.completedByDisplayName());
    body.put("completedAt", state.completedAt());
    body.put("actions", actions);
    return body;
  }

  static List<Map<String, Object>> assigneeMaps(List<TaskAssignee> assignees) {
    List<Map<String, Object>> out = new ArrayList<>();
    for (TaskAssignee assignee : assignees) {
      Map<String, Object> one = new LinkedHashMap<>();
      one.put("userId", assignee.userId());
      one.put("displayName", assignee.displayName());
      one.put("primary", assignee.primary());
      out.add(one);
    }
    return out;
  }

  /** {@code get} keeps a JSON null. {@code has} treats that null as absent. */
  private static ParsedCreate parseCreate(JsonNode body) {
    if (body == null || !body.isObject()) {
      throw field("title");
    }
    JsonNode titleNode = body.get("title");
    if (titleNode == null || titleNode.isNull() || !titleNode.isString()) {
      throw field("title");
    }
    String title = titleNode.asString().strip();
    if (title.isEmpty() || title.length() > TITLE_MAX) {
      throw field("title");
    }
    rejectOldAssignees(body);
    UUID primary = null;
    JsonNode primaryNode = body.get(PRIMARY);
    if (primaryNode != null && !primaryNode.isNull()) {
      primary = uuid(primaryNode, PRIMARY);
    }
    List<UUID> secondaries = List.of();
    JsonNode secondaryNode = body.get(SECONDARIES);
    if (secondaryNode != null && !secondaryNode.isNull()) {
      secondaries = secondaries(secondaryNode);
    }
    LocalDate startDate = null;
    JsonNode startNode = body.get("startDate");
    if (startNode != null && !startNode.isNull()) {
      startDate = date(startNode, "startDate");
    }
    LocalDate dueDate = null;
    JsonNode dueNode = body.get("dueDate");
    if (dueNode != null && !dueNode.isNull()) {
      dueDate = date(dueNode, "dueDate");
    }
    LocalTime startTime = null;
    JsonNode startTimeNode = body.get("startTime");
    if (startTimeNode != null && !startTimeNode.isNull()) {
      startTime = time(startTimeNode, "startTime");
    }
    LocalTime dueTime = null;
    JsonNode dueTimeNode = body.get("dueTime");
    if (dueTimeNode != null && !dueTimeNode.isNull()) {
      dueTime = time(dueTimeNode, "dueTime");
    }
    return new ParsedCreate(
        title,
        primary,
        secondaries,
        startDate,
        dueDate,
        startTime,
        dueTime,
        description(body.get("description")),
        starred(body.get("starred")),
        checklist(body.get("checklist")));
  }

  /**
   * Optional multi-line text of up to 2000 characters. Line breaks are kept and the outer blank
   * space is trimmed. An empty or blank string and a JSON null both mean no description.
   */
  private static String description(JsonNode node) {
    if (node == null || node.isNull()) {
      return null;
    }
    if (!node.isString()) {
      throw field("description");
    }
    String text = node.asString().strip();
    if (text.length() > DESCRIPTION_MAX) {
      throw field("description");
    }
    return text.isEmpty() ? null : text;
  }

  /**
   * The importance mark (#1138): {@code true} or {@code false}. Absent on a create is off. A JSON
   * null or any other value fails on {@code starred}.
   */
  private static boolean starred(JsonNode node) {
    if (node == null) {
      return false;
    }
    if (!node.isBoolean()) {
      throw field("starred");
    }
    return node.booleanValue();
  }

  /** Optional labels (DEC-100): up to 20 strings of 1-200 characters, trimmed. */
  private static List<String> checklist(JsonNode node) {
    if (node == null || node.isNull()) {
      return List.of();
    }
    if (!node.isArray() || node.size() > CHECKLIST_MAX) {
      throw field("checklist");
    }
    List<String> labels = new ArrayList<>();
    for (JsonNode item : node) {
      if (!item.isString()) {
        throw field("checklist");
      }
      String label = item.asString().strip();
      if (label.isEmpty() || label.length() > LABEL_MAX) {
        throw field("checklist");
      }
      labels.add(label);
    }
    return labels;
  }

  /**
   * First failing field wins: title, assignee, status, startDate, dueDate, startTime, dueTime,
   * description, starred. {@code version} is ignored. The date range is checked after merging with
   * the stored row.
   */
  private static TaskPatch parsePatch(JsonNode body) {
    if (body == null || !body.isObject()) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED);
    }
    boolean titlePresent = false;
    String title = null;
    JsonNode titleNode = body.get("title");
    if (titleNode != null) {
      titlePresent = true;
      if (titleNode.isNull() || !titleNode.isString()) {
        throw field("title");
      }
      title = titleNode.asString().strip();
      if (title.isEmpty() || title.length() > TITLE_MAX) {
        throw field("title");
      }
    }
    rejectOldAssignees(body);
    boolean primaryPresent = false;
    UUID primary = null;
    JsonNode primaryNode = body.get(PRIMARY);
    if (primaryNode != null) {
      primaryPresent = true;
      primary = primaryNode.isNull() ? null : uuid(primaryNode, PRIMARY);
    }
    boolean secondariesPresent = false;
    List<UUID> secondaries = List.of();
    JsonNode secondaryNode = body.get(SECONDARIES);
    if (secondaryNode != null) {
      secondariesPresent = true;
      secondaries = secondaryNode.isNull() ? List.of() : secondaries(secondaryNode);
    }
    boolean statusPresent = false;
    String status = null;
    JsonNode statusNode = body.get("status");
    if (statusNode != null) {
      statusPresent = true;
      if (statusNode.isNull()
          || !statusNode.isString()
          || !CANCELLED.equals(statusNode.asString())) {
        throw field("status");
      }
      status = CANCELLED;
    }
    boolean startPresent = false;
    LocalDate startDate = null;
    JsonNode startNode = body.get("startDate");
    if (startNode != null) {
      startPresent = true;
      if (!startNode.isNull()) {
        startDate = date(startNode, "startDate");
      }
    }
    boolean duePresent = false;
    LocalDate dueDate = null;
    JsonNode dueNode = body.get("dueDate");
    if (dueNode != null) {
      duePresent = true;
      if (!dueNode.isNull()) {
        dueDate = date(dueNode, "dueDate");
      }
    }
    boolean startTimePresent = false;
    LocalTime startTime = null;
    JsonNode startTimeNode = body.get("startTime");
    if (startTimeNode != null) {
      startTimePresent = true;
      if (!startTimeNode.isNull()) {
        startTime = time(startTimeNode, "startTime");
      }
    }
    boolean dueTimePresent = false;
    LocalTime dueTime = null;
    JsonNode dueTimeNode = body.get("dueTime");
    if (dueTimeNode != null) {
      dueTimePresent = true;
      if (!dueTimeNode.isNull()) {
        dueTime = time(dueTimeNode, "dueTime");
      }
    }
    boolean descriptionPresent = false;
    String description = null;
    JsonNode descriptionNode = body.get("description");
    if (descriptionNode != null) {
      descriptionPresent = true;
      description = description(descriptionNode);
    }
    JsonNode starredNode = body.get("starred");
    boolean starredPresent = starredNode != null;
    boolean starred = starred(starredNode);
    return new TaskPatch(
        titlePresent,
        title,
        primaryPresent,
        primary,
        secondariesPresent,
        secondaries,
        statusPresent,
        status,
        startPresent,
        startDate,
        duePresent,
        dueDate,
        startTimePresent,
        startTime,
        dueTimePresent,
        dueTime,
        descriptionPresent,
        description,
        starredPresent,
        starred);
  }

  /**
   * #834: {@code secondaryAssigneeUserIds} is an array of up to 20 operator ids. Repeats count
   * once. {@code []} (or {@code null} on a patch) clears them.
   */
  private static List<UUID> secondaries(JsonNode node) {
    if (!node.isArray() || node.size() > ASSIGNEE_MAX) {
      throw field(SECONDARIES);
    }
    Set<UUID> ids = new LinkedHashSet<>();
    for (JsonNode item : node) {
      ids.add(uuid(item, SECONDARIES));
    }
    return List.copyOf(ids);
  }

  /**
   * The single {@code assigneeUserId} of before #834 is refused rather than ignored, so an old
   * screen never drops an assignment without saying so. It now means the primary.
   */
  private static void rejectOldAssignees(JsonNode body) {
    if (body.get("assigneeUserId") != null) {
      throw field(PRIMARY);
    }
  }

  private static UUID uuid(JsonNode node, String name) {
    if (!node.isString()) {
      throw field(name);
    }
    try {
      return UUID.fromString(node.asString());
    } catch (IllegalArgumentException exception) {
      throw field(name);
    }
  }

  /** An ISO {@code YYYY-MM-DD} string. Anything else fails on that field. */
  private static LocalDate date(JsonNode node, String name) {
    if (!node.isString()) {
      throw field(name);
    }
    try {
      return LocalDate.parse(node.asString());
    } catch (DateTimeParseException exception) {
      throw field(name);
    }
  }

  /**
   * A {@code HH:mm} string on a 10-minute step (#833), in the event zone like the dates. Seconds,
   * other minutes, and anything else fail on that field.
   */
  private static LocalTime time(JsonNode node, String name) {
    if (!node.isString() || !node.asString().matches("\\d{2}:\\d{2}")) {
      throw field(name);
    }
    LocalTime time;
    try {
      time = LocalTime.parse(node.asString());
    } catch (DateTimeParseException exception) {
      throw field(name);
    }
    if (!TaskCommandService.onStep(time)) {
      throw field(name);
    }
    return time;
  }

  private static SceneException field(String name) {
    return new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", name));
  }

  private static RuntimeException assigneeConstraint(DataIntegrityViolationException exception) {
    Throwable cause = exception.getMostSpecificCause();
    String message = cause.getMessage();
    if (message != null && message.contains("task_assignees")) {
      return field(PRIMARY);
    }
    return exception;
  }

  private record ParsedCreate(
      String title,
      UUID primaryAssigneeUserId,
      List<UUID> secondaryAssigneeUserIds,
      LocalDate startDate,
      LocalDate dueDate,
      LocalTime startTime,
      LocalTime dueTime,
      String description,
      boolean starred,
      List<String> checklist) {}

  private record CommandView(TaskCommandResponse response, String lifecycleStatus) {}
}
