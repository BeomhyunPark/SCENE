package app.scene.event.application;

import app.scene.event.form.MealSlots;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * Arrival standing per participant for the check-in roster (E4 #456, DEC-089 Follow-up). Same
 * inputs ({@link ArrivalSource}) and the same cursor as the meal counts, so the roster's {@code
 * OVERDUE} people are the next meal's "아직 안 옴". Callers check read access first.
 */
@Component
public class ArrivalRoster {

  private final ArrivalSource source;

  ArrivalRoster(ArrivalSource source) {
    this.source = source;
  }

  /** The slot a standing is about. {@code day} is the 1-based day, {@code dayLabel} its date. */
  public record Slot(String slotId, int day, String dayLabel, String label) {}

  /** One participant. {@code slot} is null when unknown or when nothing is attended. */
  public record Arrival(ArrivalStatus status, Slot slot) {}

  /**
   * An early leaver's last attended slot (#964, DEC-117): the person's attended slots end before
   * the event's last slot. {@code date} is that slot's day, for "오늘 귀가 예정".
   */
  public record Leave(Slot slot, LocalDate date) {}

  /**
   * {@code slotted} is false when the form has no setup or no slot: then {@code byParticipant} is
   * empty and the roster shows no arrival. {@code counts} has every status, zeros included. {@code
   * zone} is the event's zone (DEC-131), the one the slot times were read in.
   */
  public record Snapshot(
      boolean slotted,
      Instant asOf,
      Slot nextMeal,
      Map<UUID, Arrival> byParticipant,
      Map<ArrivalStatus, Long> counts,
      Map<UUID, Leave> leaving,
      ZoneId zone,
      Map<UUID, String> allergy,
      Map<UUID, String> guardian) {

    /** The participant's arrival, or null when not slotted or not a submitted participant. */
    public Arrival of(UUID participantId) {
      return byParticipant.get(participantId);
    }

    /** The participant's 알레르기 answer, or null when there is none. */
    public String allergyOf(UUID participantId) {
      return allergy.get(participantId);
    }

    /** The participant's 보호자 이름 answer, or null when there is none. */
    public String guardianOf(UUID participantId) {
      return guardian.get(participantId);
    }

    /** The participant's leave slot when they leave before the event's last slot, else null. */
    public Leave leaveOf(UUID participantId) {
      return leaving.get(participantId);
    }
  }

  public Snapshot read(UUID spaceId, UUID eventId, ZoneId zone, Instant now) {
    ArrivalSource.Loaded loaded = source.load(spaceId, eventId, zone);
    Map<ArrivalStatus, Long> counts = new EnumMap<>(ArrivalStatus.class);
    for (ArrivalStatus status : ArrivalStatus.values()) {
      counts.put(status, 0L);
    }
    Map<UUID, String> allergy = new HashMap<>();
    Map<UUID, String> guardian = new HashMap<>();
    for (ArrivalSource.Person person : loaded.people()) {
      if (person.allergy() != null) {
        allergy.put(person.participantId(), person.allergy());
      }
      if (person.guardian() != null) {
        guardian.put(person.participantId(), person.guardian());
      }
    }
    if (loaded.days().isEmpty()) {
      return new Snapshot(
          false, now, null, Map.of(), counts, Map.of(), loaded.zone(), allergy, guardian);
    }
    Map<String, Slot> slots = new HashMap<>();
    Map<String, LocalDate> dates = new HashMap<>();
    String finalSlot = null;
    for (MealSlots.Day day : loaded.days()) {
      for (MealSlots.Slot slot : day.slots()) {
        slots.put(slot.optionId(), new Slot(slot.optionId(), day.day(), day.label(), slot.label()));
        dates.put(slot.optionId(), day.date());
        finalSlot = slot.optionId();
      }
    }
    Map<UUID, Leave> leaving = new HashMap<>();
    int cursor = MealTally.times(loaded.days(), loaded.scheduled(), now, loaded.zone()).cursor();
    Map<UUID, Arrival> byParticipant = new HashMap<>();
    for (ArrivalSource.Person person : loaded.people()) {
      MealTally.Standing standing =
          MealTally.standing(loaded.days(), person.attended(), person.arrived(), cursor);
      byParticipant.put(
          person.participantId(),
          new Arrival(
              standing.status(), standing.slotId() == null ? null : slots.get(standing.slotId())));
      counts.merge(standing.status(), 1L, Long::sum);
      List<String> attended = person.attended();
      if (attended != null && !attended.isEmpty() && finalSlot != null) {
        String last = attended.get(attended.size() - 1);
        if (MealSlots.order(loaded.days(), last) < MealSlots.order(loaded.days(), finalSlot)
            && slots.containsKey(last)) {
          leaving.put(person.participantId(), new Leave(slots.get(last), dates.get(last)));
        }
      }
    }
    String next = MealTally.nextMeal(loaded.days(), cursor);
    return new Snapshot(
        true,
        now,
        next == null ? null : slots.get(next),
        byParticipant,
        counts,
        leaving,
        loaded.zone(),
        allergy,
        guardian);
  }
}
