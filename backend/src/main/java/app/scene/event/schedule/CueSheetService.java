package app.scene.event.schedule;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.web.RequestBodies;
import app.scene.event.schedule.CueSheetViews.Cue;
import app.scene.event.schedule.CueSheetViews.Sheet;
import app.scene.event.schedule.mapper.CueSheetMapper;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * 큐시트 (DEC-177): the running order inside one schedule item. Reads follow the timetable: the 준비팀
 * with {@code EVENT_READ}, and a team for an item shared with it (#1273), which is 404 otherwise.
 * Writes need {@code SCHEDULE_WRITE} and take the same event lock as the timetable's own.
 *
 * <p>The sheet is not part of the publication: saving it changes no board version, publishes
 * nothing and notifies no one, and no participant response carries it.
 *
 * <p>Clocks are never stored for the plan. A cue that was started keeps its real time while the
 * item is on ({@link #RUN_WINDOW} around the item's start); outside it the times are ignored, so a
 * rehearsal the day before or a moved item starts clean.
 */
@Service
public class CueSheetService {

  static final int CUES_MAX = 60;
  static final int TITLE_MAX = 60;
  static final int PERSON_MAX = 40;
  static final int NOTE_MAX = 200;
  static final int MINUTES_MAX = 300;
  static final Duration RUN_WINDOW = Duration.ofHours(12);

  /** One stored cue. */
  record StoredCue(UUID cueId, String title, String person, int minutes, String note) {}

  private static final TypeReference<List<StoredCue>> CUES = new TypeReference<>() {};
  private static final TypeReference<Map<UUID, Instant>> STARTED = new TypeReference<>() {};

  private final ScheduleService schedule;
  private final CueSheetMapper sheets;
  private final JsonMapper json;

  public CueSheetService(ScheduleService schedule, CueSheetMapper sheets, JsonMapper json) {
    this.schedule = schedule;
    this.sheets = sheets;
    this.json = json;
  }

  @Transactional(readOnly = true)
  public Sheet read(UUID actorId, UUID eventId, UUID itemId) {
    ScheduleService.CueTarget target = schedule.openCuesForRead(actorId, eventId, itemId);
    return view(target, itemId, load(target, eventId, itemId));
  }

  /** {@code PUT}: the whole list, in order. A cue that stays keeps the time it started. */
  @Transactional
  public Sheet save(UUID actorId, UUID eventId, UUID itemId, JsonNode body) {
    int expected = RequestBodies.requiredVersion(RequestBodies.field(body, "expectedVersion"));
    List<StoredCue> cues = cues(RequestBodies.field(body, "cues"));
    ScheduleService.CueTarget target = schedule.openCuesForWrite(actorId, eventId, itemId);
    Stored now = load(target, eventId, itemId);
    if (now.version() != expected) {
      throw new SceneException(ErrorCode.CONCURRENT_MODIFICATION);
    }
    if (now.version() > 0 && now.cues().equals(cues)) {
      return view(target, itemId, now);
    }
    Map<UUID, Instant> started = new LinkedHashMap<>(now.started());
    Set<UUID> kept = new HashSet<>();
    cues.forEach(cue -> kept.add(cue.cueId()));
    started.keySet().retainAll(kept);
    sheets.save(
        target.spaceId(),
        eventId,
        itemId,
        json.writeValueAsString(cues),
        json.writeValueAsString(started),
        actorId,
        target.now());
    return view(target, itemId, new Stored(cues, started, now.version() + 1));
  }

  /**
   * {@code POST …/current}: {@code {"from", "to"}} are the running cue this phone saw and the one
   * to run, null for none. Going forward starts {@code to} now; going back drops the times after
   * it, so a press by mistake is undone. {@code 409} when someone else moved it first, so two
   * people pressing 다음 at once move it one step.
   */
  @Transactional
  public Sheet moveTo(UUID actorId, UUID eventId, UUID itemId, JsonNode body) {
    UUID from = cueOrNone(body, "from");
    UUID to = cueOrNone(body, "to");
    ScheduleService.CueTarget target = schedule.openCuesForWrite(actorId, eventId, itemId);
    Stored now = load(target, eventId, itemId);
    List<UUID> order = now.cues().stream().map(StoredCue::cueId).toList();
    if (to != null && !order.contains(to)) {
      throw new SceneException(ErrorCode.CONCURRENT_MODIFICATION);
    }
    UUID current = current(now.started());
    if (Objects.equals(current, to)) {
      return view(target, itemId, now);
    }
    if (!Objects.equals(current, from)) {
      throw new SceneException(ErrorCode.CONCURRENT_MODIFICATION);
    }
    Map<UUID, Instant> started = new LinkedHashMap<>();
    if (to != null) {
      Instant back = now.started().get(to);
      if (back != null) {
        now.started()
            .forEach(
                (cueId, at) -> {
                  if (!at.isAfter(back)) {
                    started.put(cueId, at);
                  }
                });
      } else {
        started.putAll(now.started());
        started.put(to, target.now());
      }
    }
    sheets.saveStarted(target.spaceId(), eventId, itemId, json.writeValueAsString(started));
    return view(target, itemId, new Stored(now.cues(), started, now.version()));
  }

  private record Stored(List<StoredCue> cues, Map<UUID, Instant> started, int version) {}

  private Stored load(ScheduleService.CueTarget target, UUID eventId, UUID itemId) {
    CueSheetRow row = sheets.find(target.spaceId(), eventId, itemId);
    if (row == null) {
      return new Stored(List.of(), Map.of(), 0);
    }
    Map<UUID, Instant> started = new LinkedHashMap<>(json.readValue(row.started(), STARTED));
    started.values().removeIf(at -> !running(target, at));
    if (!running(target, target.now())) {
      started.clear();
    }
    return new Stored(json.readValue(row.cues(), CUES), started, row.version());
  }

  private static boolean running(ScheduleService.CueTarget target, Instant at) {
    if (target.startsAt() == null) {
      return false;
    }
    Instant start = OffsetDateTime.parse(target.startsAt()).toInstant();
    return Duration.between(start, at).abs().compareTo(RUN_WINDOW) <= 0;
  }

  /** The cue started last. */
  private static UUID current(Map<UUID, Instant> started) {
    return started.entrySet().stream()
        .max(Map.Entry.comparingByValue())
        .map(Map.Entry::getKey)
        .orElse(null);
  }

  private static Sheet view(ScheduleService.CueTarget target, UUID itemId, Stored stored) {
    List<Cue> cues = new ArrayList<>();
    for (StoredCue cue : stored.cues()) {
      cues.add(
          new Cue(
              cue.cueId(),
              cue.title(),
              cue.person(),
              cue.minutes(),
              cue.note(),
              stored.started().get(cue.cueId())));
    }
    return new Sheet(itemId, stored.version(), cues, target.now());
  }

  private static UUID cueOrNone(JsonNode body, String name) {
    JsonNode node = RequestBodies.field(body, name);
    if (node == null) {
      throw RequestBodies.invalid(name);
    }
    return RequestBodies.nullableUuid(node, name);
  }

  private static List<StoredCue> cues(JsonNode node) {
    if (node == null || !node.isArray() || node.size() > CUES_MAX) {
      throw RequestBodies.invalid("cues");
    }
    List<StoredCue> out = new ArrayList<>();
    Set<UUID> seen = new HashSet<>();
    for (int i = 0; i < node.size(); i++) {
      JsonNode cue = node.get(i);
      UUID cueId = RequestBodies.uuid(RequestBodies.field(cue, "cueId"));
      if (cueId == null || !seen.add(cueId)) {
        throw invalid("cueId", i);
      }
      String title = text(cue, "title", TITLE_MAX, i);
      if (title == null) {
        throw invalid("title", i);
      }
      JsonNode minutes = cue.get("minutes");
      if (minutes == null
          || !minutes.isIntegralNumber()
          || !minutes.canConvertToInt()
          || minutes.asInt() < 0
          || minutes.asInt() > MINUTES_MAX) {
        throw invalid("minutes", i);
      }
      out.add(
          new StoredCue(
              cueId,
              title,
              text(cue, "person", PERSON_MAX, i),
              minutes.asInt(),
              text(cue, "note", NOTE_MAX, i)));
    }
    return out;
  }

  /** Trimmed text, or null when missing, null or blank. */
  private static String text(JsonNode cue, String name, int max, int index) {
    JsonNode node = cue.get(name);
    if (node == null || node.isNull()) {
      return null;
    }
    if (!node.isString()) {
      throw invalid(name, index);
    }
    String value = node.asString().strip();
    if (value.codePointCount(0, value.length()) > max) {
      throw invalid(name, index);
    }
    return value.isEmpty() ? null : value;
  }

  private static SceneException invalid(String field, int index) {
    return new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", field, "index", index));
  }
}
