package app.scene.event.application;

import app.scene.event.form.ArrivalSlots;
import app.scene.event.form.MealSlots;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * The counting rule of the meal counts (DEC-089 §5–§7), apart from reading, so it is tested with
 * any time. Each slot starts at its schedule item's time (DEC-090 §3: every slot has one unless the
 * operator removed it), or the meal's default time, on its day in the event zone, and has passed
 * {@link #GRACE} later. The first slot that has not passed (worship included) is the cursor. For
 * each meal slot a person attends: checked in is {@code arrived}; not checked in is {@code coming}
 * when their due slot ({@link ArrivalSlots#dueSlot}) is the cursor or later, {@code missing}
 * otherwise. A person with unknown slots counts in no slot.
 */
final class MealTally {

  /** A slot stays current until this long after it starts (DEC-089 §5). */
  static final Duration GRACE = Duration.ofHours(1);

  private static final String WORSHIP = "WORSHIP";

  private MealTally() {}

  /**
   * {@code attended} is {@link AttendedSlots#of}: slot ids in order, or null when unknown. {@code
   * departedAt} (#964, DEC-117 §7) is when the desk recorded the arrived person leaving, or null.
   */
  record Person(List<String> attended, boolean arrived, Instant departedAt) {

    Person(List<String> attended, boolean arrived) {
      this(attended, arrived, null);
    }

    /**
     * Gone for a slot that starts at or after the recorded departure (DEC-117 §7): a person who
     * leaves during lunch still ate that lunch; the dinner after is without them.
     */
    boolean goneBy(Instant slotStart) {
      return arrived && departedAt != null && !slotStart.isBefore(departedAt);
    }
  }

  record Result(String nextSlotId, MealCounts.Unknown unknown, List<MealCounts.Day> days) {}

  /**
   * Start time and passed state of every slot, and the cursor: the order ({@link MealSlots#order})
   * of the first slot that has not passed, worship included, or {@link Integer#MAX_VALUE} when all
   * have passed.
   */
  record Times(
      Map<String, LocalTime> starts,
      Map<String, Boolean> passed,
      int cursor,
      Map<String, Instant> startsAt) {}

  /** {@code scheduled} is the {@code HH:mm} start time by slot id from the schedule. */
  static Times times(
      List<MealSlots.Day> days, Map<String, String> scheduled, Instant now, ZoneId zone) {
    Map<String, LocalTime> starts = new HashMap<>();
    Map<String, Boolean> passed = new HashMap<>();
    Map<String, Instant> startsAt = new HashMap<>();
    int cursor = Integer.MAX_VALUE;
    for (MealSlots.Day day : days) {
      for (MealSlots.Slot slot : day.slots()) {
        String time = scheduled.get(slot.optionId());
        // No item holds the slot only when the operator took it off the schedule (DEC-090 §3).
        LocalTime start = LocalTime.parse(time == null ? slot.start() : time);
        starts.put(slot.optionId(), start);
        Instant begins = day.date().atTime(start).atZone(zone).toInstant();
        startsAt.put(slot.optionId(), begins);
        Instant over = begins.plus(GRACE);
        boolean gone = !now.isBefore(over);
        passed.put(slot.optionId(), gone);
        if (!gone && cursor == Integer.MAX_VALUE) {
          cursor = MealSlots.order(days, slot.optionId());
        }
      }
    }
    return new Times(starts, passed, cursor, startsAt);
  }

  /** The next meal: the first meal slot at the cursor or after, or null when none is left. */
  static String nextMeal(List<MealSlots.Day> days, int cursor) {
    for (MealSlots.Day day : days) {
      for (MealSlots.Slot slot : day.slots()) {
        if (!WORSHIP.equals(slot.meal()) && MealSlots.order(days, slot.optionId()) >= cursor) {
          return slot.optionId();
        }
      }
    }
    return null;
  }

  /**
   * Where one person stands for the arrival roster (E4, DEC-089 Follow-up). {@code slotId} is the
   * due slot the status is about, null when unknown or when nothing is attended.
   */
  record Standing(ArrivalStatus status, String slotId) {}

  /**
   * The roster rule, so it names the same people as the meal counts. Checked in is {@code ARRIVED}
   * (slot: arrival slot). Unknown slots are {@code UNKNOWN}. Not checked in: {@code OVERDUE} when
   * the person attends the next meal and its due slot has passed, which is exactly the next meal's
   * {@code missing}; else {@code COMING} at the due slot of the first attended slot from the cursor
   * on whose due slot has not passed; else {@code PASSED} (no attended slot left to come for, or
   * only the rest of a run that already started without the next meal).
   */
  static Standing standing(
      List<MealSlots.Day> days, List<String> attended, boolean arrived, int cursor) {
    if (arrived) {
      return new Standing(ArrivalStatus.ARRIVED, ArrivalSlots.arrival(attended));
    }
    if (attended == null) {
      return new Standing(ArrivalStatus.UNKNOWN, null);
    }
    String next = nextMeal(days, cursor);
    if (next != null && attended.contains(next)) {
      String due = ArrivalSlots.dueSlot(days, attended, next);
      if (MealSlots.order(days, due) < cursor) {
        return new Standing(ArrivalStatus.OVERDUE, due);
      }
    }
    String last = null;
    for (String id : attended) {
      String due = ArrivalSlots.dueSlot(days, attended, id);
      if (MealSlots.order(days, id) >= cursor && MealSlots.order(days, due) >= cursor) {
        return new Standing(ArrivalStatus.COMING, due);
      }
      last = due;
    }
    return new Standing(ArrivalStatus.PASSED, last);
  }

  /** {@code scheduled} is the {@code HH:mm} start time by slot id from the schedule. */
  static Result count(
      List<MealSlots.Day> days,
      Map<String, String> scheduled,
      List<Person> people,
      Instant now,
      ZoneId zone) {
    Times times = times(days, scheduled, now, zone);
    Map<String, LocalTime> starts = times.starts();
    Map<String, Boolean> passed = times.passed();
    int cursor = times.cursor();

    // arrived, coming, missing; planned also holds people who left (DEC-117 §7)
    Map<String, long[]> counts = new HashMap<>();
    Map<String, Long> planned = new HashMap<>();
    long unknown = 0;
    long unknownArrived = 0;
    for (Person person : people) {
      List<String> ids = person.attended();
      if (ids == null) {
        unknown++;
        if (person.arrived()) {
          unknownArrived++;
        }
        continue;
      }
      for (String id : ids) {
        long[] count = counts.computeIfAbsent(id, key -> new long[3]);
        planned.merge(id, 1L, Long::sum);
        if (person.goneBy(times.startsAt().get(id))) {
          // Left before this slot (DEC-117 §7): still planned, no longer arrived or reflected.
          continue;
        }
        if (person.arrived()) {
          count[0]++;
        } else if (MealSlots.order(days, ArrivalSlots.dueSlot(days, ids, id)) >= cursor) {
          count[1]++;
        } else {
          count[2]++;
        }
      }
    }

    String next = null;
    List<MealCounts.Day> out = new ArrayList<>();
    for (MealSlots.Day day : days) {
      List<MealCounts.Slot> slots = new ArrayList<>();
      for (MealSlots.Slot slot : day.slots()) {
        if (WORSHIP.equals(slot.meal())) {
          continue;
        }
        String id = slot.optionId();
        if (next == null && MealSlots.order(days, id) >= cursor) {
          next = id;
        }
        long[] count = counts.getOrDefault(id, new long[3]);
        slots.add(
            new MealCounts.Slot(
                id,
                slot.meal(),
                slot.label(),
                starts.get(id).toString(),
                scheduled.containsKey(id),
                passed.get(id),
                planned.getOrDefault(id, 0L),
                count[0],
                count[1],
                count[2],
                count[0] + count[1]));
      }
      if (!slots.isEmpty()) {
        out.add(new MealCounts.Day(day.day(), day.date().toString(), day.label(), slots));
      }
    }
    return new Result(next, new MealCounts.Unknown(unknown, unknownArrived), out);
  }
}
