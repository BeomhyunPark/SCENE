package app.scene.event.schedule.paste;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.event.notice.polish.AiDailyCalls;
import app.scene.event.notice.polish.AiProperties;
import app.scene.event.notice.polish.ContactMask;
import app.scene.event.schedule.ScheduleService;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;

/**
 * 일정표 "붙여넣기" (DEC-104): a timetable the operator pasted goes to the model once and comes back as
 * rows the code has checked. Nothing is saved: the screen shows the rows in a table, and only "작업본에
 * 추가" ({@code POST …/schedule/items/batch}) writes. Only the event name, the period and the pasted
 * text go out, with phone numbers and email addresses replaced by placeholders. Logs carry the
 * event, the outcome, the row count, tokens and time, never the text.
 */
@Service
public class SchedulePaste {

  static final String FEATURE = "SCHEDULE_PASTE";
  static final int TEXT_MAX = 6000;
  static final int ROWS_MAX = ScheduleService.ADD_ALL_MAX;

  private static final Logger log = LoggerFactory.getLogger(SchedulePaste.class);

  /** What the screen gets back. */
  public record Result(List<PasteRows.Draft> items) {}

  private final AiProperties properties;
  private final PasteModel model;
  private final ScheduleService schedule;
  private final AiDailyCalls daily;

  public SchedulePaste(
      AiProperties properties, PasteModel model, ScheduleService schedule, AiDailyCalls daily) {
    this.properties = properties;
    this.model = model;
    this.schedule = schedule;
    this.daily = daily;
  }

  /** Whether the key is set. Off: the screen shows no button and the POST is 404. */
  public boolean available() {
    return properties.enabled();
  }

  /**
   * 404 off → 403/409 as a schedule write (and 409 without a period) → 400 → 429 daily limit → 502
   * model → rows.
   */
  public Result read(UUID actorId, UUID eventId, JsonNode body) {
    if (!available()) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    ScheduleService.PasteTarget target = schedule.openForPaste(actorId, eventId);
    String text = text(body);
    if (text.isEmpty() || text.length() > TEXT_MAX) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "text"));
    }
    daily.take(FEATURE, target.spaceId(), eventId);

    ContactMask mask = new ContactMask();
    List<String> days =
        target.days().stream().map(d -> d.day() + "일차 " + d.date() + " " + d.dayLabel()).toList();
    PasteModel.Request request = new PasteModel.Request(target.eventName(), days, mask.mask(text));
    LocalDate start = LocalDate.parse(target.days().getFirst().date());
    int dayCount = target.days().size();
    long started = System.nanoTime();
    try {
      PasteModel.Reply reply = model.read(request);
      daily.used(FEATURE, target.spaceId(), eventId, reply.inputTokens(), reply.outputTokens());
      List<PasteRows.Draft> rows =
          (reply.rows() == null ? List.<PasteModel.Row>of() : reply.rows())
              .stream()
                  .limit(ROWS_MAX)
                  .map(row -> PasteRows.check(unmasked(row, mask), start, dayCount))
                  .toList();
      long problems = rows.stream().filter(r -> !r.problems().isEmpty()).count();
      log.info(
          "schedule paste ok event={} model={} rows={} withProblems={} inputTokens={}"
              + " outputTokens={} ms={}",
          eventId,
          properties.model(),
          rows.size(),
          problems,
          reply.inputTokens(),
          reply.outputTokens(),
          millis(started));
      return new Result(rows);
    } catch (PasteModel.Failure e) {
      log.warn(
          "schedule paste failed event={} model={} reason={} ms={}",
          eventId,
          properties.model(),
          e.getMessage(),
          millis(started));
      throw new SceneException(ErrorCode.AI_FAILED);
    }
  }

  /** Placeholders go back to the real values in the title and the place. */
  private static PasteModel.Row unmasked(PasteModel.Row row, ContactMask mask) {
    return new PasteModel.Row(
        row.day(),
        row.startTime(),
        row.endTime(),
        row.title() == null ? null : mask.unmask(row.title()),
        row.place() == null ? null : mask.unmask(row.place()),
        row.category());
  }

  private static String text(JsonNode body) {
    if (body == null || body.get("text") == null || body.get("text").isNull()) {
      return "";
    }
    JsonNode value = body.get("text");
    if (!value.isString()) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "text"));
    }
    return value.asString().strip();
  }

  private static long millis(long started) {
    return (System.nanoTime() - started) / 1_000_000;
  }
}
