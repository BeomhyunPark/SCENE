package app.scene.event.schedule.paste;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.event.lifecycle.EventDays;
import app.scene.event.lifecycle.EventZone;
import app.scene.event.notice.polish.AiDailyCalls;
import app.scene.event.notice.polish.AiProperties;
import app.scene.event.notice.polish.ContactMask;
import app.scene.event.schedule.ScheduleService;
import app.scene.event.schedule.ScheduleViews;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;

/**
 * 일정표 "붙여넣기" (DEC-104): a timetable the operator pasted goes to the model once and comes back as
 * rows the code has checked. Nothing is saved: the screen shows the rows in a table, and only "작업본에
 * 추가" ({@code POST …/schedule/items/batch}) writes. Only the event name, the period, the pasted
 * text (phone numbers and email addresses replaced by placeholders) and up to five photos go out;
 * photos go as they are and are kept nowhere (DEC-104 Follow-up 2026-12-09). Logs carry the event,
 * the outcome, the photo count and bytes, the row count, tokens and time, never the text or photos.
 */
@Service
public class SchedulePaste {

  static final String FEATURE = "SCHEDULE_PASTE";
  static final int TEXT_MAX = 6000;

  /**
   * Photos per call, and each photo's size after base64 decoding (DEC-104 Follow-up 2026-12-09).
   */
  static final int IMAGES_MAX = 5;

  public static final int IMAGE_BYTES_MAX = 3 * 1024 * 1024;
  static final Set<String> IMAGE_TYPES = Set.of("image/jpeg", "image/png", "image/webp");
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
    if (text.length() > TEXT_MAX) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "text"));
    }
    List<PasteModel.Image> images = images(body);
    if (text.isEmpty() && images.isEmpty()) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "text"));
    }
    daily.take(FEATURE, target.spaceId(), eventId);

    ContactMask mask = new ContactMask();
    List<String> days = dayLines(target.days());
    PasteModel.Request request =
        new PasteModel.Request(
            target.eventName(),
            days,
            mask.mask(text),
            images,
            abroad(target.zone(), target.days()));
    int imageBytes = images.stream().mapToInt(PasteModel.Image::bytes).sum();
    // #1324: the target's days are the event days, which on days apart skip the gaps.
    EventDays period =
        EventDays.of(target.days().stream().map(day -> LocalDate.parse(day.date())).toList());
    long started = System.nanoTime();
    try {
      PasteModel.Reply reply = model.read(request);
      daily.used(
          FEATURE, target.spaceId(), eventId, actorId, reply.inputTokens(), reply.outputTokens());
      List<PasteRows.Draft> rows =
          (reply.rows() == null ? List.<PasteModel.Row>of() : reply.rows())
              .stream()
                  .limit(ROWS_MAX)
                  .map(
                      row ->
                          inZone(
                              PasteRows.check(
                                  unmasked(images.isEmpty() ? row : stripped(row), mask), period),
                              target.zone()))
                  .toList();
      long problems = rows.stream().filter(r -> !r.problems().isEmpty()).count();
      log.info(
          "schedule paste ok event={} model={} images={} imageBytes={} rows={} withProblems={}"
              + " inputTokens={} outputTokens={} ms={}",
          eventId,
          properties.model(FEATURE),
          images.size(),
          imageBytes,
          rows.size(),
          problems,
          reply.inputTokens(),
          reply.outputTokens(),
          millis(started));
      return new Result(rows);
    } catch (PasteModel.Failure e) {
      log.warn(
          "schedule paste failed event={} model={} images={} imageBytes={} reason={} ms={}",
          eventId,
          properties.model(FEATURE),
          images.size(),
          imageBytes,
          e.getMessage(),
          millis(started));
      throw new SceneException(ErrorCode.AI_FAILED);
    }
  }

  /**
   * With photos, a phone number or email the model wrote in the title or the place came from a
   * photo (the pasted text's own ones are placeholders by now): it is taken out, not put back. The
   * screen paints contacts over before sending; this is the second net for what the reader missed.
   */
  private static PasteModel.Row stripped(PasteModel.Row row) {
    return new PasteModel.Row(
        row.day(),
        row.startTime(),
        row.endTime(),
        row.title() == null ? null : ContactMask.strip(row.title()),
        row.place() == null ? null : ContactMask.strip(row.place()),
        row.category(),
        row.koreaTime());
  }

  /** Placeholders go back to the real values in the title and the place. */
  private static PasteModel.Row unmasked(PasteModel.Row row, ContactMask mask) {
    return new PasteModel.Row(
        row.day(),
        row.startTime(),
        row.endTime(),
        row.title() == null ? null : mask.unmask(row.title()),
        row.place() == null ? null : mask.unmask(row.place()),
        row.category(),
        row.koreaTime());
  }

  /**
   * For the model (#1411): empty for an event in Korea, else the event zone and how far its clock
   * is from Korea's on the first day ({@code Asia/Phnom_Penh, 한국보다 2시간 늦음}).
   */
  static String abroad(ZoneId zone, List<ScheduleViews.Day> days) {
    if (EventZone.DEFAULT.equals(zone)) {
      return "";
    }
    LocalDate first = days.isEmpty() ? LocalDate.now(zone) : LocalDate.parse(days.get(0).date());
    LocalDateTime noon = first.atTime(12, 0);
    int minutes =
        (EventZone.DEFAULT.getRules().getOffset(noon).getTotalSeconds()
                - zone.getRules().getOffset(noon).getTotalSeconds())
            / 60;
    if (minutes == 0) {
      return zone.getId() + ", 한국과 같은 시각";
    }
    int abs = Math.abs(minutes);
    String gap = abs / 60 + "시간" + (abs % 60 == 0 ? "" : " " + abs % 60 + "분");
    return zone.getId() + ", 한국보다 " + gap + (minutes > 0 ? " 늦음" : " 빠름");
  }

  /** A row in Korea time only where the event is abroad: in Korea every time is Korea's. */
  static PasteRows.Draft inZone(PasteRows.Draft row, ZoneId zone) {
    if (!row.koreaTime() || !EventZone.DEFAULT.equals(zone)) {
      return row;
    }
    return new PasteRows.Draft(
        row.day(),
        row.startTime(),
        row.endTime(),
        row.title(),
        row.place(),
        row.category(),
        row.problems(),
        row.original(),
        false);
  }

  /** One line per event day for the model: {@code 1일차 2027-02-26 2월 26일 (금)}. */
  static List<String> dayLines(List<ScheduleViews.Day> days) {
    return days.stream().map(d -> d.day() + "일차 " + d.date() + " " + d.dayLabel()).toList();
  }

  /** {@code text}, stripped; empty when missing. */
  public static String text(JsonNode body) {
    if (body == null || body.get("text") == null || body.get("text").isNull()) {
      return "";
    }
    JsonNode value = body.get("text");
    if (!value.isString()) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "text"));
    }
    return value.asString().strip();
  }

  /**
   * {@code images}: up to {@link #IMAGES_MAX} of {@code {mediaType, data}}, {@code data} base64 (no
   * {@code data:} prefix). Each must decode, be at most {@link #IMAGE_BYTES_MAX} bytes, and start
   * like the type it claims. Anything else is {@code 400} on {@code images}; the bytes are dropped
   * when the request ends.
   */
  public static List<PasteModel.Image> images(JsonNode body) {
    return images(body, IMAGES_MAX);
  }

  /** As above, up to {@code max} of them (DEC-191: the pages of a plan). */
  public static List<PasteModel.Image> images(JsonNode body, int max) {
    JsonNode value = body == null ? null : body.get("images");
    if (value == null || value.isNull()) {
      return List.of();
    }
    if (!value.isArray() || value.size() > max) {
      throw imagesInvalid();
    }
    List<PasteModel.Image> images = new ArrayList<>();
    for (JsonNode item : value) {
      JsonNode type = item.get("mediaType");
      JsonNode data = item.get("data");
      if (type == null || !type.isString() || data == null || !data.isString()) {
        throw imagesInvalid();
      }
      String mediaType = type.asString();
      String base64 = data.asString();
      // Cheap bound before decoding: base64 is 4 characters for 3 bytes.
      if (!IMAGE_TYPES.contains(mediaType)
          || base64.isEmpty()
          || base64.length() > (IMAGE_BYTES_MAX / 3 + 1) * 4) {
        throw imagesInvalid();
      }
      byte[] bytes;
      try {
        bytes = Base64.getDecoder().decode(base64);
      } catch (IllegalArgumentException e) {
        throw imagesInvalid();
      }
      if (bytes.length > IMAGE_BYTES_MAX || !looksLike(mediaType, bytes)) {
        throw imagesInvalid();
      }
      images.add(new PasteModel.Image(mediaType, base64, bytes.length));
    }
    return List.copyOf(images);
  }

  /** The file's first bytes match the type it claims. */
  public static boolean looksLike(String mediaType, byte[] b) {
    return switch (mediaType) {
      case "image/jpeg" ->
          b.length > 3 && (b[0] & 0xff) == 0xff && (b[1] & 0xff) == 0xd8 && (b[2] & 0xff) == 0xff;
      case "image/png" ->
          b.length > 8
              && Arrays.equals(
                  Arrays.copyOf(b, 8),
                  new byte[] {(byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n'});
      case "image/webp" ->
          b.length > 12
              && b[0] == 'R'
              && b[1] == 'I'
              && b[2] == 'F'
              && b[3] == 'F'
              && b[8] == 'W'
              && b[9] == 'E'
              && b[10] == 'B'
              && b[11] == 'P';
      default -> false;
    };
  }

  private static SceneException imagesInvalid() {
    return new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "images"));
  }

  private static long millis(long started) {
    return (System.nanoTime() - started) / 1_000_000;
  }
}
