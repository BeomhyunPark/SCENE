package app.scene.event.planimport;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.event.OperatorEventCommandService;
import app.scene.event.notice.polish.AiDailyCalls;
import app.scene.event.notice.polish.AiProperties;
import app.scene.event.notice.polish.ContactMask;
import app.scene.event.schedule.paste.PasteModel;
import app.scene.event.schedule.paste.SchedulePaste;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.BiConsumer;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;

/**
 * 기획서로 행사 만들기 (DEC-191): the plan of an earlier event goes to the model once and comes back as the
 * event, its timetable, its tasks and its application form, each checked ({@link PlanReading}).
 * Nothing is saved and there is no event yet: the screen shows it, and 행사 만들기 makes everything
 * through the ordinary calls. The names and contacts were covered on the operator's device; the
 * server sees only their labels, sends them on as they are, and does not log the plan.
 */
@Service
public class EventPlanImport {

  static final String FEATURE = "EVENT_PLAN";

  /** About fifteen pages of text. */
  static final int TEXT_MAX = 30_000;

  static final int PAGES_MAX = 20;

  /** Of all pages together; the body stays under nginx's 21 MB as base64. */
  static final int PAGES_BYTES_MAX = 15 * 1024 * 1024;

  private static final ZoneId ZONE = ZoneId.of("Asia/Seoul");
  private static final Logger log = LoggerFactory.getLogger(EventPlanImport.class);

  private final AiProperties properties;
  private final EventPlanModel model;
  private final OperatorEventCommandService events;
  private final AiDailyCalls daily;
  private final Clock clock;

  public EventPlanImport(
      AiProperties properties,
      EventPlanModel model,
      OperatorEventCommandService events,
      AiDailyCalls daily,
      Clock clock) {
    this.properties = properties;
    this.model = model;
    this.events = events;
    this.daily = daily;
    this.clock = clock;
  }

  /** How many questions were read so far: their check needs all of them. */
  record Asked(int count) {}

  /**
   * 404 off → 404/403/409 as an event create → 400 → 429 daily limit → 502 model. {@code onItem}
   * gets {@code info}, then each {@code schedule} and {@code task}, {@code question} while the form
   * is read and {@code form} at the end, while the model is still writing. {@code AI_FAILED} may
   * also come after some.
   */
  public void read(UUID actorId, UUID spaceId, JsonNode body, BiConsumer<String, Object> onItem) {
    if (!properties.enabled()) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    events.ensureMayCreate(actorId, spaceId);
    String text = SchedulePaste.text(body);
    if (text.length() > TEXT_MAX) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "text"));
    }
    List<PasteModel.Image> pages = SchedulePaste.images(body, PAGES_MAX);
    int bytes = pages.stream().mapToInt(PasteModel.Image::bytes).sum();
    if (bytes > PAGES_BYTES_MAX) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "images"));
    }
    if (text.isEmpty() && pages.isEmpty()) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "text"));
    }
    daily.take(FEATURE, spaceId);

    PlanReading reading = new PlanReading(pages.size(), LocalDate.ofInstant(clock.instant(), ZONE));
    AtomicLong firstMs = new AtomicLong(-1);
    long started = System.nanoTime();
    try {
      EventPlanModel.Reply reply =
          model.read(
              new EventPlanModel.Request(ContactMask.strip(text), pages),
              item -> {
                firstMs.compareAndSet(-1, millis(started));
                hand(reading, item, onItem);
              });
      daily.used(FEATURE, spaceId, null, actorId, reply.inputTokens(), reply.outputTokens());
      if (firstMs.get() < 0) {
        throw new PasteModel.Failure("empty");
      }
      reading.form().ifPresent(form -> onItem.accept("form", form));
      log.info(
          "event plan ok space={} model={} chars={} pages={} bytes={} rows={} tasks={} questions={}"
              + " inputTokens={} outputTokens={} firstMs={} ms={}",
          spaceId,
          properties.model(FEATURE),
          text.length(),
          pages.size(),
          bytes,
          reading.rows(),
          reading.tasks(),
          reading.questions(),
          reply.inputTokens(),
          reply.outputTokens(),
          firstMs.get(),
          millis(started));
    } catch (PasteModel.Failure e) {
      log.warn(
          "event plan failed space={} model={} chars={} pages={} bytes={} reason={} firstMs={}"
              + " ms={}",
          spaceId,
          properties.model(FEATURE),
          text.length(),
          pages.size(),
          bytes,
          e.getMessage(),
          firstMs.get(),
          millis(started));
      throw new SceneException(ErrorCode.AI_FAILED);
    }
  }

  private static void hand(
      PlanReading reading, EventPlanModel.Item item, BiConsumer<String, Object> onItem) {
    switch (item) {
      case EventPlanModel.Info info -> onItem.accept("info", reading.info(info));
      case EventPlanModel.Row row ->
          reading.row(row).ifPresent(checked -> onItem.accept("schedule", checked));
      case EventPlanModel.Todo todo ->
          reading.task(todo).ifPresent(checked -> onItem.accept("task", checked));
      case EventPlanModel.Question question -> {
        reading.question(question);
        onItem.accept("question", new Asked(reading.questions()));
      }
    }
  }

  private static long millis(long started) {
    return (System.nanoTime() - started) / 1_000_000;
  }
}
