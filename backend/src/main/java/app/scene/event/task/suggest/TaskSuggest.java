package app.scene.event.task.suggest;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.web.PageRequest;
import app.scene.event.aicontext.EventContext;
import app.scene.event.lifecycle.EventDays;
import app.scene.event.lifecycle.EventProfile;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.notice.polish.AiDailyCalls;
import app.scene.event.notice.polish.AiProperties;
import app.scene.event.notice.polish.ContactMask;
import app.scene.event.overview.EventOverview;
import app.scene.event.overview.EventOverviewService;
import app.scene.event.retrospective.PastRetrospective;
import app.scene.event.retrospective.RetrospectiveRepository;
import app.scene.event.task.OperatorTaskCommandService;
import app.scene.event.task.TaskListRow;
import app.scene.event.task.TaskRepository;
import java.time.Clock;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.Consumer;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/**
 * "추천 받기" on the task screen (DEC-100): the event's name, kind, length, how far away it is, the
 * place, the titles of tasks that already exist, and the latest finished event of the same type's
 * retrospective with that event's name (#1202, #1359, names and contacts masked in the text, cut to
 * 2,000 characters), and the event overview (#1208: purpose, audience, budget as a rough size) go
 * and, when there are any, the schedule and how many have applied (DEC-163) go to the model once;
 * it answers with up to ten task candidates with a short checklist. Nothing is saved: the screen
 * lets the operator pick, and the picked ones are created through the ordinary task create. The
 * server turns "N days before" into a date. No participant and no operator name goes out. Logs
 * carry the event, the outcome, tokens and time (whole, and until the first task), never the text.
 *
 * <p>The model writes its answer task by task, and {@link #suggest(UUID, UUID, Consumer)} hands
 * each one on as soon as it is checked (#1363). Only a whole answer is charged.
 */
@Service
public class TaskSuggest {

  static final String FEATURE = "TASK_SUGGEST";
  static final int MAX_TASKS = 10;
  static final int MAX_ITEMS = 3;
  static final int TITLE_MAX = 60;
  static final int ITEM_MAX = 80;
  static final int MAX_DAYS_BEFORE = 365;
  static final int TITLES_SENT = 100;
  static final int RETRO_MAX = 2000;

  private static final Logger log = LoggerFactory.getLogger(TaskSuggest.class);
  private static final Map<String, String> TYPES =
      Map.of(
          "RETREAT", "수련회",
          "VISION_TRIP", "비전트립",
          "OUTREACH", "전도·아웃리치",
          "SHORT_TERM_MISSION", "단기선교",
          "BIBLE_SCHOOL", "성경학교",
          "CAMP", "캠프",
          "WORKSHOP", "워크숍",
          "OTHER", "기타");

  /** One candidate for the screen. {@code dueDate} is null when there is none to give. */
  public record Suggestion(String title, List<String> checklist, LocalDate dueDate) {}

  public record Result(List<Suggestion> suggestions) {}

  private final AiProperties properties;
  private final TaskSuggestModel model;
  private final OperatorTaskCommandService access;
  private final TaskRepository tasks;
  private final EventRepository events;
  private final AiDailyCalls daily;
  private final RetrospectiveRepository retrospectives;
  private final EventOverviewService overviews;
  private final EventContext context;
  private final Clock clock;

  public TaskSuggest(
      AiProperties properties,
      TaskSuggestModel model,
      OperatorTaskCommandService access,
      TaskRepository tasks,
      EventRepository events,
      AiDailyCalls daily,
      RetrospectiveRepository retrospectives,
      EventOverviewService overviews,
      EventContext context,
      Clock clock) {
    this.properties = properties;
    this.model = model;
    this.access = access;
    this.tasks = tasks;
    this.events = events;
    this.daily = daily;
    this.retrospectives = retrospectives;
    this.overviews = overviews;
    this.context = context;
    this.clock = clock;
  }

  /** Whether the key is set. Off: the screen shows no button and the POST is 404. */
  public boolean available() {
    return properties.enabled();
  }

  /** 404 off → 404/403 task write → 409 archived → 429 daily limit → 502 model → result. */
  public Result suggest(UUID actorId, UUID eventId) {
    List<Suggestion> all = new ArrayList<>();
    suggest(actorId, eventId, all::add);
    return new Result(all);
  }

  /**
   * As above, one by one: {@code onSuggestion} gets each usable candidate on this thread while the
   * model is still writing. Every refusal comes before the first one; {@code AI_FAILED} may also
   * come after some, and what was given stays good.
   */
  public void suggest(UUID actorId, UUID eventId, Consumer<Suggestion> onSuggestion) {
    if (!available()) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    UUID spaceId = access.openForTaskWrite(actorId, eventId);
    EventProfile event =
        events
            .findProfile(eventId)
            .orElseThrow(() -> new SceneException(ErrorCode.RESOURCE_NOT_FOUND));
    if ("ARCHIVED".equals(event.lifecycleStatus())) {
      throw new SceneException(
          ErrorCode.EVENT_ARCHIVED, Map.of("eventStatus", event.lifecycleStatus()));
    }
    List<String> existing =
        tasks.list(spaceId, eventId, null, PageRequest.of(0, TITLES_SENT)).stream()
            .map(TaskListRow::title)
            .toList();
    // #1185: the first answer on an event with no tasks yet is on us, not the space's credits.
    boolean free = existing.isEmpty() && !daily.usedBefore(FEATURE, spaceId, eventId);
    daily.take(FEATURE, spaceId, eventId, free);

    LocalDate today = LocalDate.now(clock.withZone(event.zone()));
    EventOverview overview = overviews.stored(spaceId, eventId);
    PastRetrospective last =
        retrospectives.latestOfTypeWithoutNames(spaceId, eventId, event.eventType()).orElse(null);
    ContactMask mask = new ContactMask();
    TaskSuggestModel.Request request =
        new TaskSuggestModel.Request(
            mask.mask(event.name().strip()),
            typeWord(event.eventType()),
            period(event.days()),
            timing(event.startDate(), event.endDate(), today),
            event.place() == null ? "" : mask.mask(event.place().strip()),
            existing.stream().map(title -> mask.mask(title.strip())).toList(),
            last == null ? "" : mask.mask(last.eventName().strip()),
            last == null ? "" : RetrospectiveCut.cut(mask.mask(last.body().strip()), RETRO_MAX),
            overview.purpose() == null ? "" : mask.mask(overview.purpose()),
            overview.audience() == null ? "" : mask.mask(overview.audience()),
            budgetWords(overview.budgetWon()),
            context.schedule(actorId, eventId),
            context.applicants(actorId, eventId));
    Picker picker = new Picker(existing, event.startDate(), today);
    AtomicLong firstMs = new AtomicLong(-1);
    long started = System.nanoTime();
    try {
      TaskSuggestModel.Reply reply =
          model.suggest(
              request,
              candidate ->
                  picker
                      .pick(candidate)
                      .ifPresent(
                          suggestion -> {
                            firstMs.compareAndSet(-1, millis(started));
                            onSuggestion.accept(suggestion);
                          }));
      daily.used(
          FEATURE, spaceId, eventId, actorId, reply.inputTokens(), reply.outputTokens(), free);
      if (reply.tasks().isEmpty()) {
        throw new TaskSuggestModel.Failure("empty");
      }
      log.info(
          "task suggest ok event={} model={} free={} tasks={} inputTokens={} outputTokens={}"
              + " firstMs={} ms={}",
          eventId,
          properties.model(FEATURE),
          free,
          picker.kept(),
          reply.inputTokens(),
          reply.outputTokens(),
          firstMs.get(),
          millis(started));
    } catch (TaskSuggestModel.Failure e) {
      log.warn(
          "task suggest failed event={} model={} reason={} tasks={} firstMs={} ms={}",
          eventId,
          properties.model(FEATURE),
          e.getMessage(),
          picker.kept(),
          firstMs.get(),
          millis(started));
      throw new SceneException(ErrorCode.AI_FAILED);
    }
  }

  /** The event kind as a Korean word; also used by {@link ChecklistSuggest} and "다음 할 일". */
  public static String typeWord(String eventType) {
    // Map.of refuses a null key; an event may have no kind.
    return eventType == null ? "미정" : TYPES.getOrDefault(eventType, "미정");
  }

  /** {@link #period(LocalDate, LocalDate)}; on days apart the day count and "띄엄띄엄" (#1324). */
  public static String period(EventDays days) {
    if (days.apart()) {
      return days.count() + "일간 (날짜가 띄엄띄엄)";
    }
    return period(days.start(), days.end());
  }

  public static String period(LocalDate start, LocalDate end) {
    if (start == null) {
      return "미정";
    }
    long days = end == null ? 1 : ChronoUnit.DAYS.between(start, end) + 1;
    return days + "일간";
  }

  public static String timing(LocalDate start, LocalDate end, LocalDate today) {
    if (start == null) {
      return "날짜 미정";
    }
    if (today.isBefore(start)) {
      return "행사 시작까지 " + ChronoUnit.DAYS.between(today, start) + "일 남음";
    }
    LocalDate last = end == null ? start : end;
    return today.isAfter(last) ? "행사가 끝남" : "행사 진행 중";
  }

  /**
   * Keeps what is usable, drops the rest, and turns "N days before" into a date. One per answer: it
   * remembers the titles so far, so a task never comes twice.
   */
  static final class Picker {
    private final Set<String> seen = new HashSet<>();
    private final LocalDate start;
    private final LocalDate today;
    private int kept;

    Picker(List<String> existing, LocalDate start, LocalDate today) {
      existing.forEach(title -> seen.add(key(title)));
      this.start = start;
      this.today = today;
    }

    int kept() {
      return kept;
    }

    Optional<Suggestion> pick(TaskSuggestModel.Candidate candidate) {
      String title = candidate.title() == null ? "" : candidate.title().strip();
      if (kept == MAX_TASKS
          || title.isEmpty()
          || title.length() > TITLE_MAX
          || !seen.add(key(title))) {
        return Optional.empty();
      }
      List<String> items = new ArrayList<>();
      for (String item :
          candidate.checklist() == null ? List.<String>of() : candidate.checklist()) {
        String label = item == null ? "" : item.strip();
        if (!label.isEmpty() && label.length() <= ITEM_MAX && items.size() < MAX_ITEMS) {
          items.add(label);
        }
      }
      kept++;
      return Optional.of(
          new Suggestion(title, items, dueDate(candidate.daysBefore(), start, today)));
    }
  }

  /** The start date minus N days, only when it is not already past. */
  static LocalDate dueDate(int daysBefore, LocalDate start, LocalDate today) {
    if (start == null || daysBefore < 0 || daysBefore > MAX_DAYS_BEFORE) {
      return null;
    }
    LocalDate due = start.minusDays(daysBefore);
    return due.isBefore(today) ? null : due;
  }

  /** "약 300만 원" (#1208): the model needs the size, not the exact figure. */
  static String budgetWords(Long won) {
    if (won == null) {
      return "";
    }
    if (won == 0) {
      return "없음";
    }
    if (won < 10_000) {
      return won + "원";
    }
    long man = Math.round(won / 10_000.0);
    return man >= 10_000 && man % 10_000 == 0 ? "약 " + man / 10_000 + "억 원" : "약 " + man + "만 원";
  }

  private static String key(String title) {
    return title.replaceAll("\\s+", "").toLowerCase();
  }

  private static long millis(long started) {
    return (System.nanoTime() - started) / 1_000_000;
  }
}
