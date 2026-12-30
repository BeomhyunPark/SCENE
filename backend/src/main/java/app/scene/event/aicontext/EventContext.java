package app.scene.event.aicontext;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.event.application.ApplicationSummary;
import app.scene.event.application.ApplicationSummaryService;
import app.scene.event.notice.polish.ContactMask;
import app.scene.event.schedule.ScheduleResponses.Board;
import app.scene.event.schedule.ScheduleResponses.OperatorItem;
import app.scene.event.schedule.ScheduleService;
import app.scene.event.task.OperatorTaskCommandService;
import java.util.List;
import java.util.UUID;
import java.util.function.Supplier;
import org.springframework.stereotype.Component;

/**
 * What other parts of the event tell an AI feature (DEC-163): whatever is there at the moment it is
 * asked, and nothing when there is none. Every read is the one the asker's own screen makes, so a
 * team STAFF gets their team's tasks and shared items only, and what the asker may not read is left
 * out. Phone numbers and emails are taken out; no assignee, writer or description goes.
 *
 * <p>Call it outside a transaction: a refused read would mark a shared one rollback-only.
 */
@Component
public class EventContext {

  // What is added to a request is paid for on every press, so it stays short.
  static final int SCHEDULE_MAX = 40;
  static final int TASKS_MAX = 30;
  static final int TEXT_MAX = 40;
  private static final int TASKS_READ = 100;

  private final ScheduleService schedule;
  private final OperatorTaskCommandService tasks;
  private final ApplicationSummaryService applications;

  public EventContext(
      ScheduleService schedule,
      OperatorTaskCommandService tasks,
      ApplicationSummaryService applications) {
    this.schedule = schedule;
    this.tasks = tasks;
    this.applications = applications;
  }

  /** A line of the context and the row it stands for. */
  public record Line(UUID id, String text) {}

  /** One line per item within the event days: {@code 1일차 18:00 저녁 식사 (식당)}. */
  public List<String> schedule(UUID actorId, UUID eventId) {
    return scheduleLines(actorId, eventId).stream().map(Line::text).toList();
  }

  public List<Line> scheduleLines(UUID actorId, UUID eventId) {
    Board board = ifAllowed(() -> schedule.board(actorId, eventId));
    if (board == null) {
      return List.of();
    }
    return board.items().stream()
        .filter(item -> !item.outOfPeriod())
        .limit(SCHEDULE_MAX)
        .map(item -> new Line(item.itemId(), line(item)))
        .toList();
  }

  /**
   * Titles of {@code team}'s tasks (null: the 준비팀's), without cancelled ones and {@code
   * exceptTaskId}. A team STAFF gets their own team's, as on the task screen.
   */
  public List<String> taskTitles(UUID actorId, UUID eventId, UUID team, UUID exceptTaskId) {
    return taskLines(actorId, eventId, team, exceptTaskId).stream().map(Line::text).toList();
  }

  public List<Line> taskLines(UUID actorId, UUID eventId, UUID team, UUID exceptTaskId) {
    var page = ifAllowed(() -> tasks.list(actorId, eventId, 0, TASKS_READ, null, team));
    if (page == null) {
      return List.of();
    }
    return page.items().stream()
        .filter(task -> !"CANCELLED".equals(task.status()) && !task.taskId().equals(exceptTaskId))
        .map(task -> new Line(task.taskId(), ContactMask.strip(task.title())))
        .filter(task -> !task.text().isEmpty())
        .limit(TASKS_MAX)
        .map(task -> new Line(task.id(), clip(task.text())))
        .toList();
  }

  /** How many have applied so far; 0 also when the asker may not read it. */
  public long applicants(UUID actorId, UUID eventId) {
    ApplicationSummary summary = ifAllowed(() -> applications.summary(actorId, eventId));
    return summary == null ? 0 : summary.total();
  }

  /** The read, or null when the asker may not make it. */
  public static <T> T ifAllowed(Supplier<T> read) {
    try {
      return read.get();
    } catch (SceneException e) {
      if (e.code() == ErrorCode.FORBIDDEN) {
        return null;
      }
      throw e;
    }
  }

  private static String line(OperatorItem item) {
    String place = item.place() == null ? "" : clip(ContactMask.strip(item.place()));
    return item.day()
        + "일차 "
        + item.startTime()
        + (item.koreaTime() ? " (한국 시각)" : "")
        + " "
        + clip(ContactMask.strip(item.title()))
        + (place.isEmpty() ? "" : " (" + place + ")");
  }

  private static String clip(String text) {
    return text.codePointCount(0, text.length()) <= TEXT_MAX
        ? text
        : text.substring(0, text.offsetByCodePoints(0, TEXT_MAX)) + "…";
  }
}
