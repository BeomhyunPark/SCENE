package app.scene.event.schedule;

import app.scene.event.schedule.mapper.ScheduleChoiceMapper;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Component;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/**
 * {@code schedule_choices} and its picks (DEC-189), read back into records. Not transactional:
 * every call runs in the caller's transaction.
 */
@Component
public class ScheduleChoiceStore {

  /** One stored choice. */
  record Choice(UUID choiceId, String title, String speaker, String place, int capacity) {}

  /** The stored list. {@code openNow}: switched on, the event running and the item not begun. */
  record Stored(boolean open, List<Choice> choices, int version, boolean running) {

    static final Stored NONE = new Stored(false, List.of(), 0, true);

    boolean openNow(String startsAt, Instant now) {
      return open && running && !started(startsAt, now);
    }

    Choice find(UUID choiceId) {
      return choices.stream()
          .filter(choice -> choice.choiceId().equals(choiceId))
          .findFirst()
          .orElse(null);
    }
  }

  /** {@link Stored} with one participant's pick, null for nothing. */
  record Own(Stored stored, Choice picked) {}

  private static final TypeReference<List<Choice>> CHOICES = new TypeReference<>() {};

  private final ScheduleChoiceMapper mapper;
  private final JsonMapper json;

  ScheduleChoiceStore(ScheduleChoiceMapper mapper, JsonMapper json) {
    this.mapper = mapper;
    this.json = json;
  }

  static boolean started(String startsAt, Instant now) {
    return startsAt != null && !now.isBefore(OffsetDateTime.parse(startsAt).toInstant());
  }

  Stored load(UUID spaceId, UUID eventId, UUID itemId) {
    ScheduleChoicesRow row = mapper.find(spaceId, eventId, itemId);
    return row == null
        ? Stored.NONE
        : new Stored(row.open(), read(row.choices()), row.version(), row.running());
  }

  /**
   * Holds the item's row until the transaction ends, then reads it: one pick at a time, so the
   * seats counted after this are the real ones.
   */
  Stored lock(UUID spaceId, UUID eventId, UUID itemId) {
    mapper.lock(spaceId, eventId, itemId);
    return load(spaceId, eventId, itemId);
  }

  Map<UUID, Integer> counts(UUID spaceId, UUID eventId) {
    Map<UUID, Integer> out = new HashMap<>();
    for (ChoiceCountRow row : mapper.counts(spaceId, eventId)) {
      out.put(row.itemId(), row.choices());
    }
    return out;
  }

  /** By item id, only items that hold a choice. */
  Map<UUID, Own> own(UUID spaceId, UUID eventId, UUID participantId) {
    Map<UUID, Own> out = new HashMap<>();
    for (OwnChoiceRow row : mapper.findOwn(spaceId, eventId, participantId)) {
      Stored stored = new Stored(row.open(), read(row.choices()), row.version(), row.running());
      if (!stored.choices().isEmpty()) {
        out.put(row.itemId(), new Own(stored, stored.find(row.pickedId())));
      }
    }
    return out;
  }

  void save(
      UUID spaceId, UUID eventId, UUID itemId, List<Choice> choices, UUID actorId, Instant at) {
    mapper.save(spaceId, eventId, itemId, json.writeValueAsString(choices), actorId, at);
  }

  void setOpen(UUID spaceId, UUID eventId, UUID itemId, boolean open, UUID actorId, Instant at) {
    mapper.setOpen(spaceId, eventId, itemId, open, actorId, at);
  }

  /** Seats taken by choice id; a choice nobody picked is missing. */
  Map<UUID, Integer> picked(UUID itemId) {
    Map<UUID, Integer> out = new HashMap<>();
    for (PickCountRow row : mapper.pickCounts(itemId)) {
      out.put(row.choiceId(), row.picked());
    }
    return out;
  }

  UUID pickOf(UUID itemId, UUID participantId) {
    return mapper.findPick(itemId, participantId);
  }

  void pick(
      UUID spaceId, UUID eventId, UUID itemId, UUID participantId, UUID choiceId, Instant at) {
    mapper.pick(spaceId, eventId, itemId, participantId, choiceId, at);
  }

  void unpick(UUID itemId, UUID participantId) {
    mapper.unpick(itemId, participantId);
  }

  void dropPicks(UUID itemId, List<UUID> choiceIds) {
    mapper.dropPicks(itemId, choiceIds);
  }

  List<ChoicePersonRow> people(UUID spaceId, UUID eventId, UUID itemId) {
    return mapper.findPeople(spaceId, eventId, itemId);
  }

  /** A withdrawn person's seats go back, in the withdraw's transaction (DEC-084 §4). */
  public void removeWithdrawn(UUID spaceId, UUID eventId, UUID participantId) {
    mapper.removeWithdrawn(spaceId, eventId, participantId);
  }

  private List<Choice> read(String text) {
    return json.readValue(text, CHOICES);
  }
}
