package app.scene.event.task.suggest;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.event.aicontext.EventContext;
import app.scene.event.lifecycle.EventAccessGate;
import app.scene.event.lifecycle.EventProfile;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.notice.polish.AiDailyCalls;
import app.scene.event.notice.polish.AiProperties;
import app.scene.event.notice.polish.ContactMask;
import app.scene.event.overview.EventOverview;
import app.scene.event.overview.EventOverviewService;
import app.scene.event.task.ChecklistItemRow;
import app.scene.event.task.OperatorTaskCommandService;
import app.scene.event.task.TaskChecklistItemRepository;
import app.scene.event.task.TaskProgressService;
import app.scene.event.task.TaskRow;
import app.scene.event.team.TeamScope;
import java.time.Clock;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;

/**
 * "AI로 체크리스트 추천" on the task detail (#1072) and the create screen (#1459). Plan A (user decision
 * 2026-12-10, widened 2026-12-23): the event, the task title and description, the items it already
 * has, and the schedule and other tasks' titles as far as the asker sees them (DEC-163) go to the
 * model once, with phones and emails masked; it answers with a few items. Nothing is saved: the
 * screen lets the operator pick, and the picked ones are added through {@code POST …/items}. The
 * same people who may add an item may ask. Logs carry the event, task, outcome, tokens and time,
 * never the text.
 */
@Service
public class ChecklistSuggest {

  static final String FEATURE = "TASK_CHECKLIST";
  static final int MAX_ITEMS = 8;
  static final int ITEM_MAX = 80;
  static final int DESCRIPTION_SENT = 2000;

  private static final Logger log = LoggerFactory.getLogger(ChecklistSuggest.class);

  public record Result(List<String> items) {}

  private final AiProperties properties;
  private final ChecklistSuggestModel model;
  private final EventAccessGate gate;
  private final TaskProgressService progress;
  private final OperatorTaskCommandService commands;
  private final TaskChecklistItemRepository checklist;
  private final EventRepository events;
  private final AiDailyCalls daily;
  private final EventOverviewService overviews;
  private final EventContext context;
  private final TeamScope teams;
  private final Clock clock;

  public ChecklistSuggest(
      AiProperties properties,
      ChecklistSuggestModel model,
      EventAccessGate gate,
      TaskProgressService progress,
      OperatorTaskCommandService commands,
      TaskChecklistItemRepository checklist,
      EventRepository events,
      AiDailyCalls daily,
      EventOverviewService overviews,
      EventContext context,
      TeamScope teams,
      Clock clock) {
    this.properties = properties;
    this.model = model;
    this.gate = gate;
    this.progress = progress;
    this.commands = commands;
    this.checklist = checklist;
    this.events = events;
    this.daily = daily;
    this.overviews = overviews;
    this.context = context;
    this.teams = teams;
    this.clock = clock;
  }

  /**
   * 404 off → event gate → 404 task → 403 → 409 archived, done, cancelled → 400 full → 429 daily
   * limit or credits → 502 model → result.
   */
  public Result suggest(UUID actorId, UUID eventId, UUID taskId) {
    if (!properties.enabled()) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    UUID spaceId = opened.location().spaceId();
    TaskRow task = progress.requireItemEdit(spaceId, eventId, taskId, gate.actor(actorId, opened));
    List<String> existing =
        checklist.findAll(spaceId, eventId, taskId).stream().map(ChecklistItemRow::label).toList();
    return ask(
        actorId,
        eventId,
        spaceId,
        taskId,
        teams.taskTeam(spaceId, eventId, taskId),
        task.title(),
        task.description(),
        existing);
  }

  /**
   * #1459: the same for a task still being written on the create screen, so nothing is stored yet.
   * The body is the create body; {@link OperatorTaskCommandService#openDraft} judges it.
   */
  public Result suggestDraft(UUID actorId, UUID eventId, JsonNode body) {
    if (!properties.enabled()) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    OperatorTaskCommandService.TaskDraft draft = commands.openDraft(actorId, eventId, body);
    return ask(
        actorId,
        eventId,
        draft.spaceId(),
        null,
        draft.teamId(),
        draft.title(),
        draft.description(),
        draft.checklist());
  }

  /** {@code taskId} is null for a task not stored yet. */
  private Result ask(
      UUID actorId,
      UUID eventId,
      UUID spaceId,
      UUID taskId,
      UUID teamId,
      String title,
      String taskDescription,
      List<String> existing) {
    int room = TaskProgressService.CHECKLIST_MAX - existing.size();
    if (room <= 0) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "checklist"));
    }
    EventProfile event =
        events
            .findProfile(eventId)
            .orElseThrow(() -> new SceneException(ErrorCode.RESOURCE_NOT_FOUND));
    daily.take(FEATURE, spaceId, eventId);

    EventOverview overview = overviews.stored(spaceId, eventId);
    ContactMask mask = new ContactMask();
    String description = taskDescription == null ? "" : taskDescription.strip();
    if (description.length() > DESCRIPTION_SENT) {
      description = description.substring(0, DESCRIPTION_SENT);
    }
    ChecklistSuggestModel.Request request =
        new ChecklistSuggestModel.Request(
            mask.mask(event.name().strip()),
            TaskSuggest.typeWord(event.eventType()),
            TaskSuggest.period(event.days()),
            TaskSuggest.timing(
                event.startDate(), event.endDate(), LocalDate.now(clock.withZone(event.zone()))),
            event.place() == null ? "" : mask.mask(event.place().strip()),
            overview.purpose() == null ? "" : mask.mask(overview.purpose()),
            overview.audience() == null ? "" : mask.mask(overview.audience()),
            mask.mask(title.strip()),
            mask.mask(description),
            existing.stream().map(label -> mask.mask(label.strip())).toList(),
            context.schedule(actorId, eventId),
            context.taskTitles(actorId, eventId, teamId, taskId));
    long started = System.nanoTime();
    try {
      ChecklistSuggestModel.Reply reply = model.suggest(request);
      daily.used(FEATURE, spaceId, eventId, actorId, reply.inputTokens(), reply.outputTokens());
      Result result = check(reply, existing, room, mask);
      log.info(
          "checklist suggest ok event={} task={} model={} items={} inputTokens={} outputTokens={}"
              + " ms={}",
          eventId,
          taskId,
          properties.model(FEATURE),
          result.items().size(),
          reply.inputTokens(),
          reply.outputTokens(),
          millis(started));
      return result;
    } catch (TaskSuggestModel.Failure e) {
      log.warn(
          "checklist suggest failed event={} task={} model={} reason={} ms={}",
          eventId,
          taskId,
          properties.model(FEATURE),
          e.getMessage(),
          millis(started));
      throw new SceneException(ErrorCode.AI_FAILED);
    }
  }

  /**
   * Keeps usable items: trimmed, 1-80 characters after the contacts are put back, not one the task
   * already has or a repeat, at most {@link #MAX_ITEMS} and never more than the room left. An empty
   * answer is a failure; an answer whose items were all dropped is an empty result.
   */
  static Result check(
      ChecklistSuggestModel.Reply reply, List<String> existing, int room, ContactMask mask)
      throws TaskSuggestModel.Failure {
    if (reply.items() == null || reply.items().isEmpty()) {
      throw new TaskSuggestModel.Failure("empty");
    }
    Set<String> seen = new HashSet<>();
    existing.forEach(label -> seen.add(key(label)));
    List<String> kept = new ArrayList<>();
    for (String raw : reply.items()) {
      if (kept.size() == Math.min(MAX_ITEMS, room)) {
        break;
      }
      String label = raw == null ? "" : mask.unmask(raw.strip()).strip();
      if (label.isEmpty() || label.length() > ITEM_MAX || !seen.add(key(label))) {
        continue;
      }
      kept.add(label);
    }
    return new Result(kept);
  }

  private static String key(String label) {
    return label.replaceAll("\\s+", "").toLowerCase();
  }

  private static long millis(long started) {
    return (System.nanoTime() - started) / 1_000_000;
  }
}
