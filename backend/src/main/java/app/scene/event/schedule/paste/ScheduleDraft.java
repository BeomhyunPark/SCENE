package app.scene.event.schedule.paste;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.event.aicontext.EventContext;
import app.scene.event.lifecycle.EventDays;
import app.scene.event.lifecycle.EventProfile;
import app.scene.event.notice.polish.AiDailyCalls;
import app.scene.event.notice.polish.AiProperties;
import app.scene.event.notice.polish.ContactMask;
import app.scene.event.overview.EventOverview;
import app.scene.event.overview.EventOverviewService;
import app.scene.event.retrospective.PastRetrospective;
import app.scene.event.retrospective.RetrospectiveRepository;
import app.scene.event.schedule.ScheduleItemRow;
import app.scene.event.schedule.ScheduleService;
import app.scene.event.task.suggest.RetrospectiveCut;
import app.scene.event.task.suggest.TaskSuggest;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.Consumer;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;

/**
 * "새로 짜기" on the AI timetable screen (DEC-149): the model drafts the whole timetable from the event
 * (name, kind, place, days, overview, the items already there, the task titles and the last
 * retrospective of the same kind, DEC-163), from what the operator tapped ({@link DraftAnswers})
 * and, when there is any, from an earlier event's timetable or notes. Every row passes the same
 * check as a pasted one ({@link PasteRows}) and goes to the screen as soon as it is written;
 * nothing is saved until "작업본에 추가". No participant goes out; phones and emails are masked, and any
 * the model still wrote are taken out. Only a whole answer is charged. Logs carry counts, tokens
 * and times, never the text or photos.
 */
@Service
public class ScheduleDraft {

  /** Shorter than the task suggestion's: only how the days went matters here (DEC-163). */
  static final int RETRO_MAX = 800;

  static final String FEATURE = "SCHEDULE_DRAFT";
  static final int EXISTING_SENT = 100;

  private static final Logger log = LoggerFactory.getLogger(ScheduleDraft.class);

  private final AiProperties properties;
  private final ScheduleDraftModel model;
  private final ScheduleService schedule;
  private final EventOverviewService overviews;
  private final AiDailyCalls daily;
  private final EventContext context;
  private final RetrospectiveRepository retrospectives;

  public ScheduleDraft(
      AiProperties properties,
      ScheduleDraftModel model,
      ScheduleService schedule,
      EventOverviewService overviews,
      AiDailyCalls daily,
      EventContext context,
      RetrospectiveRepository retrospectives) {
    this.properties = properties;
    this.model = model;
    this.schedule = schedule;
    this.overviews = overviews;
    this.daily = daily;
    this.context = context;
    this.retrospectives = retrospectives;
  }

  /**
   * 404 off → 403/409 as a schedule write (and 409 without a period) → 400 → 429 → rows one by one
   * on this thread. Every refusal comes before the first row; {@code AI_FAILED} may also come after
   * some, and what was given stays good.
   */
  public void draft(UUID actorId, UUID eventId, JsonNode body, Consumer<PasteRows.Draft> onRow) {
    if (!properties.enabled()) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    ScheduleService.DraftTarget target = schedule.openForDraft(actorId, eventId);
    String reference = SchedulePaste.text(body);
    if (reference.length() > SchedulePaste.TEXT_MAX) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "text"));
    }
    List<PasteModel.Image> images = SchedulePaste.images(body);
    DraftAnswers answers = DraftAnswers.of(body);
    daily.take(FEATURE, target.spaceId(), eventId);

    ContactMask mask = new ContactMask();
    ScheduleDraftModel.Request request =
        request(actorId, target, eventId, answers, mask.mask(reference), images);
    EventProfile event = target.event();
    EventDays period = event.days();
    AtomicInteger kept = new AtomicInteger();
    AtomicLong firstMs = new AtomicLong(-1);
    long started = System.nanoTime();
    try {
      ScheduleDraftModel.Reply reply =
          model.draft(
              request,
              row -> {
                if (kept.get() == SchedulePaste.ROWS_MAX) {
                  return;
                }
                kept.incrementAndGet();
                firstMs.compareAndSet(-1, millis(started));
                onRow.accept(
                    SchedulePaste.inZone(
                        PasteRows.check(withoutContacts(row, mask), period), event.zone()));
              });
      daily.used(
          FEATURE, target.spaceId(), eventId, actorId, reply.inputTokens(), reply.outputTokens());
      if (kept.get() == 0) {
        throw new PasteModel.Failure("empty");
      }
      log.info(
          "schedule draft ok event={} model={} referenceChars={} images={} rows={} inputTokens={}"
              + " outputTokens={} firstMs={} ms={}",
          eventId,
          properties.model(FEATURE),
          reference.length(),
          images.size(),
          kept.get(),
          reply.inputTokens(),
          reply.outputTokens(),
          firstMs.get(),
          millis(started));
    } catch (PasteModel.Failure e) {
      log.warn(
          "schedule draft failed event={} model={} referenceChars={} images={} reason={} rows={}"
              + " firstMs={} ms={}",
          eventId,
          properties.model(FEATURE),
          reference.length(),
          images.size(),
          e.getMessage(),
          kept.get(),
          firstMs.get(),
          millis(started));
      throw new SceneException(ErrorCode.AI_FAILED);
    }
  }

  private ScheduleDraftModel.Request request(
      UUID actorId,
      ScheduleService.DraftTarget target,
      UUID eventId,
      DraftAnswers answers,
      String reference,
      List<PasteModel.Image> images) {
    EventProfile event = target.event();
    EventOverview overview = overviews.stored(target.spaceId(), eventId);
    PastRetrospective last =
        retrospectives
            .latestOfTypeWithoutNames(target.spaceId(), eventId, event.eventType())
            .orElse(null);
    return new ScheduleDraftModel.Request(
        masked(event.name()),
        TaskSuggest.typeWord(event.eventType()),
        masked(event.place()),
        SchedulePaste.dayLines(target.days()),
        event.checkInDaily(),
        event.words().meeting().word,
        event.words().group().word,
        masked(overview.purpose()),
        masked(overview.audience()),
        target.items().stream().limit(EXISTING_SENT).map(ScheduleDraft::line).toList(),
        answers.lines(event, target.days(), ScheduleDraft::masked),
        reference,
        images,
        SchedulePaste.abroad(event.zone(), target.days()),
        context.taskTitles(actorId, eventId, null, null),
        last == null ? "" : masked(last.eventName()),
        last == null ? "" : RetrospectiveCut.cut(masked(last.body()), RETRO_MAX));
  }

  /** {@code 1일차 18:00~19:00 저녁 식사}. */
  private static String line(ScheduleItemRow item) {
    return item.day()
        + "일차 "
        + item.startTime()
        + (item.endTime() == null ? "" : "~" + item.endTime())
        + (item.koreaTime() ? " (한국 시각)" : "")
        + " "
        + masked(item.title());
  }

  /** Nothing the model answers puts these back, so each text can have a mask of its own. */
  private static String masked(String text) {
    return text == null ? "" : new ContactMask().mask(text.strip());
  }

  /** A draft needs no phone or email: a placeholder is turned back only to be taken out whole. */
  private static PasteModel.Row withoutContacts(PasteModel.Row row, ContactMask mask) {
    return new PasteModel.Row(
        row.day(),
        row.startTime(),
        row.endTime(),
        row.title() == null ? null : ContactMask.strip(mask.unmask(row.title())),
        row.place() == null ? null : ContactMask.strip(mask.unmask(row.place())),
        row.category(),
        row.koreaTime());
  }

  private static long millis(long started) {
    return (System.nanoTime() - started) / 1_000_000;
  }
}
