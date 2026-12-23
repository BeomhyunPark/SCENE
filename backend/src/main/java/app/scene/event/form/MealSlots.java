package app.scene.event.form;

import app.scene.event.lifecycle.EventDays;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import tools.jackson.databind.JsonNode;

/**
 * The day-by-day meal and worship slots of a stored setup (DEC-070), and which of them one
 * participant attends. The application summary (DEC-073) and the group board (DEC-072) both read
 * slots here, so a slot has the same id, order and label in both and the board's per-slot counts
 * add up to the summary's.
 *
 * <p>A slot id is the {@code MEALS} option id ({@code opt_d<day>_<column key>}). Days follow {@code
 * setup.schedule}, slots in a day follow the setup's columns ({@link FormSetup#columns}: 아침 → 점심 →
 * 저녁 → 집회 unless the operator changed them, #1320), and a day without a slot is left out.
 */
public final class MealSlots {

  /** Default start of each usual kind, for a slot built without a column. */
  private static final Map<String, String> DEFAULT_STARTS =
      Map.of("BREAKFAST", "08:00", "LUNCH", "12:00", "DINNER", "18:00", "WORSHIP", "19:30");

  /** The usual column keys in order, for {@link #order(String)}. */
  private static final List<String> USUAL = List.of("breakfast", "lunch", "dinner", "worship");

  /** Room for this many columns in one day's order numbers. */
  private static final int STRIDE = 100;

  private MealSlots() {}

  /** {@code HH:mm} default start of a usual {@code meal} (BREAKFAST, LUNCH, DINNER or WORSHIP). */
  public static String defaultStart(String meal) {
    String start = DEFAULT_STARTS.get(meal);
    if (start == null) {
      throw new IllegalArgumentException(meal);
    }
    return start;
  }

  /** Schedule item category of a {@code meal}: WORSHIP for worship, MEAL otherwise (DEC-090 §1). */
  public static String category(String meal) {
    return "WORSHIP".equals(meal) ? "WORSHIP" : "MEAL";
  }

  /**
   * {@code meal} is the column kind: BREAKFAST, LUNCH, DINNER or WORSHIP, or MEAL for a meal the
   * operator added (#1320). {@code start} is the column's {@code HH:mm} default start, and {@code
   * order} the slot's place in slot order: day, then column.
   */
  public record Slot(String optionId, String meal, String label, String start, int order) {

    /** A slot of the four usual columns, as before #1320. */
    public Slot(String optionId, String meal, String label) {
      this(optionId, meal, label, defaultStart(meal), MealSlots.order(optionId));
    }

    /** True for a worship slot, which 식수 does not count. */
    public boolean worship() {
      return "WORSHIP".equals(meal);
    }
  }

  /** {@code label} is the generated day label, for example {@code 1월 22일 (금)}. */
  public record Day(int day, LocalDate date, String label, List<Slot> slots) {}

  /**
   * The setup's days that have a slot. Empty when the setup is null, or has no start date or no
   * schedule, or no day has a slot. {@code labels} gives the current {@code MEALS} option label for
   * a slot id, or null to use the column's word. {@code meeting} is the event's word for the
   * worship column ({@code EventWords.Meeting}), the word a form without {@code MEALS} shows.
   */
  public static List<Day> days(JsonNode setup, Function<String, String> labels, String meeting) {
    if (setup == null) {
      return List.of();
    }
    EventDays period = period(setup);
    JsonNode schedule = setup.path("schedule");
    if (period.isEmpty() || !schedule.isArray()) {
      return List.of();
    }
    List<FormSetup.Column> columns = FormSetup.columns(setup);
    List<Day> days = new ArrayList<>();
    for (int day = 1; day <= schedule.size(); day++) {
      JsonNode entry = schedule.get(day - 1);
      List<Slot> slots = new ArrayList<>();
      for (int index = 0; index < columns.size(); index++) {
        FormSetup.Column column = columns.get(index);
        if (!entry.path(column.key()).booleanValue()) {
          continue;
        }
        String id = "opt_d" + day + "_" + column.key();
        String label = labels.apply(id);
        slots.add(
            new Slot(
                id,
                column.kind(),
                label == null ? column.word(meeting) : label,
                column.start(),
                day * STRIDE + index));
      }
      if (!slots.isEmpty()) {
        LocalDate date = period.date(day);
        days.add(new Day(day, date, FormPreset.dayLabel(date), List.copyOf(slots)));
      }
    }
    return List.copyOf(days);
  }

  /**
   * Current option labels of the {@code MEALS} question, by option id, from its stored config. Read
   * even when the question is turned off. A null config gives no label.
   */
  public static Function<String, String> labels(JsonNode mealsConfig) {
    Map<String, String> out = new HashMap<>();
    JsonNode options = mealsConfig == null ? null : mealsConfig.get("options");
    if (options != null && options.isArray()) {
      for (JsonNode option : options) {
        if (option.path("optionId").isString() && option.path("label").isString()) {
          out.put(option.get("optionId").asString(), option.get("label").asString());
        }
      }
    }
    return out::get;
  }

  /**
   * {@code attendance.mode} of a stored setup: the one place the modes are told apart. A setup
   * saved before the key existed is SLOTS.
   */
  public static FormSetup.Mode mode(JsonNode setup) {
    JsonNode mode = setup == null ? null : setup.path("attendance").path("mode");
    if (mode == null || !mode.isString()) {
      return FormSetup.Mode.SLOTS;
    }
    return switch (mode.asString()) {
      case "RANGE" -> FormSetup.Mode.RANGE;
      case "DAYS" -> FormSetup.Mode.DAYS;
      case "DAY_SLOTS" -> FormSetup.Mode.DAY_SLOTS;
      default -> FormSetup.Mode.SLOTS;
    };
  }

  /**
   * True when the setup card shows its day table (#1328): someone may attend only some slots
   * ({@code attendance.partial} or a stored {@code worshipOnly}), or 식수 is on. Otherwise everyone
   * attends every slot and nothing reads the table's cells, so the card hides it and a setup save
   * puts no meal or worship item on the schedule. The screen keeps the same rule.
   */
  public static boolean dayTableAsked(JsonNode setup, boolean mealsOn) {
    if (mealsOn) {
      return true;
    }
    JsonNode attendance = setup == null ? null : setup.path("attendance");
    return attendance != null
        && (attendance.path("partial").booleanValue()
            || attendance.path("worshipOnly").booleanValue());
  }

  /**
   * The {@code MEALS} option id of an event day in DAYS mode (#1328). It has no {@code _}, so it is
   * never a slot id ({@code opt_d<day>_<column key>}) and {@link #day(String)} reads it as -1.
   */
  public static String dayOptionId(int day) {
    return "opt_d" + day;
  }

  /**
   * Position of a usual slot id in slot order (day, then breakfast → lunch → dinner → worship), or
   * -1 when {@code id} is not one. A setup may have other columns (#1320): use {@link #order(List,
   * String)} for its slots.
   */
  public static int order(String id) {
    int day = day(id);
    if (day < 0) {
      return -1;
    }
    int index = USUAL.indexOf(id.substring(id.indexOf('_', 5) + 1));
    return index < 0 ? -1 : day * STRIDE + index;
  }

  /**
   * Position of a slot id in the slot order of {@code days}, or -1. A slot the day no longer has
   * still has a place when its column is on another day, so an answer made before the operator
   * unchecked it keeps its place.
   */
  public static int order(List<Day> days, String id) {
    if (id == null) {
      return -1;
    }
    int day = day(id);
    if (day < 0) {
      return -1;
    }
    String key = key(id);
    for (Day each : days) {
      for (Slot slot : each.slots()) {
        if (key.equals(key(slot.optionId()))) {
          return day * STRIDE + slot.order() % STRIDE;
        }
      }
    }
    return -1;
  }

  /** Position of a slot id among {@code columns} (day, then column), or -1. */
  static int columnOrder(List<FormSetup.Column> columns, String id) {
    int day = day(id);
    if (day < 0) {
      return -1;
    }
    String key = key(id);
    for (int index = 0; index < columns.size(); index++) {
      if (columns.get(index).key().equals(key)) {
        return day * STRIDE + index;
      }
    }
    return -1;
  }

  private static String key(String id) {
    return id.substring(id.indexOf('_', 5) + 1);
  }

  /** Day number of a slot id, or -1. */
  public static int day(String id) {
    if (id == null || !id.startsWith("opt_d")) {
      return -1;
    }
    int bar = id.indexOf('_', 5);
    if (bar < 0 || bar == id.length() - 1) {
      return -1;
    }
    try {
      return Integer.parseInt(id.substring(5, bar));
    } catch (NumberFormatException exception) {
      return -1;
    }
  }

  /**
   * One participant's answers that decide attended slots. Each is the stored value of a visible
   * question, or null: {@code meals} is {@code MEALS}, {@code arrival} and {@code departure} are
   * {@code ARRIVAL_SLOT} and {@code DEPARTURE_SLOT} (DEC-074).
   */
  public record Answers(JsonNode meals, JsonNode arrival, JsonNode departure) {}

  /** {@code kind} values, as the summary and the board name them. */
  public static final String FULL = "FULL";

  public static final String PARTIAL = "PARTIAL";
  public static final String WORSHIP_ONLY = "WORSHIP_ONLY";

  /**
   * Slot ids the participant attends, in slot order. The one rule for the summary, the board, the
   * table and the CSV (DEC-073, DEC-074).
   *
   * <ul>
   *   <li>A full attendee ({@code kind} FULL) attends every slot.
   *   <li>In SLOTS and DAY_SLOTS mode, and for a worship-only attendee in any mode, the slots
   *       chosen in {@code MEALS}.
   *   <li>In RANGE mode a partial attendee attends every slot from the arrival slot to the
   *       departure slot, both included.
   *   <li>In DAYS mode (#1328) a partial attendee attends every slot of the days chosen in {@code
   *       MEALS}.
   * </ul>
   *
   * Null means unknown: no usable answer (the question is off, the application came before it, or a
   * range runs backwards).
   */
  public static List<String> attended(
      JsonNode setup, List<Day> days, String kind, Answers answers) {
    if (FULL.equals(kind)) {
      return attended(days, true, null);
    }
    if (mode(setup) == FormSetup.Mode.RANGE && PARTIAL.equals(kind)) {
      int from = order(days, optionId(answers.arrival()));
      int to = order(days, optionId(answers.departure()));
      if (from < 0 || to < 0 || from > to) {
        return null;
      }
      List<String> out = new ArrayList<>();
      for (Day day : days) {
        for (Slot slot : day.slots()) {
          int at = slot.order();
          if (at >= from && at <= to) {
            out.add(slot.optionId());
          }
        }
      }
      return out;
    }
    if (mode(setup) == FormSetup.Mode.DAYS && PARTIAL.equals(kind)) {
      return byDay(days, answers.meals());
    }
    return attended(days, false, answers.meals());
  }

  /** Every slot of the days chosen in a DAYS-mode {@code MEALS} answer, or null without one. */
  private static List<String> byDay(List<Day> days, JsonNode mealsAnswer) {
    if (mealsAnswer == null || !mealsAnswer.path("optionIds").isArray()) {
      return null;
    }
    Set<String> chosen = new HashSet<>();
    for (JsonNode id : mealsAnswer.get("optionIds")) {
      if (id.isString()) {
        chosen.add(id.asString());
      }
    }
    List<String> out = new ArrayList<>();
    for (Day day : days) {
      if (chosen.contains(dayOptionId(day.day()))) {
        day.slots().forEach(slot -> out.add(slot.optionId()));
      }
    }
    return out;
  }

  /**
   * Nights a RANGE-mode partial attendee sleeps over: night {@code n} (the evening of day {@code
   * n}) when they arrive on day {@code n} or earlier and leave on day {@code n + 1} or later. Null
   * when the range is unknown, as in {@link #attended(JsonNode, List, String, Answers)}.
   */
  public static List<Integer> nights(List<FormSetup.Column> columns, Answers answers) {
    String arrival = optionId(answers.arrival());
    String departure = optionId(answers.departure());
    int from = columnOrder(columns, arrival);
    int to = columnOrder(columns, departure);
    if (from < 0 || to < 0 || from > to) {
      return null;
    }
    List<Integer> out = new ArrayList<>();
    for (int night = day(arrival); night < day(departure); night++) {
      out.add(night);
    }
    return out;
  }

  /**
   * One participant's answers that decide lodging nights, besides the slot answers. {@code
   * lodgingAsked} is whether the form has a visible {@code LODGING} question; {@code lodging} and
   * {@code noLodging} are the stored values of the visible {@code LODGING} and {@code NO_LODGING}
   * questions, or null.
   */
  public record LodgingAnswers(boolean lodgingAsked, JsonNode lodging, JsonNode noLodging) {}

  /**
   * The event days the setup was saved for: {@code generatedFor.startDate} to {@code endDate}, or
   * {@code generatedFor.dates} for an event on days apart (#1324). No days without a usable period.
   */
  public static EventDays period(JsonNode setup) {
    JsonNode generated = setup == null ? null : setup.path("generatedFor");
    if (generated == null || !generated.path("startDate").isString()) {
      return EventDays.none();
    }
    JsonNode dates = generated.path("dates");
    if (dates.isArray() && !dates.isEmpty()) {
      List<LocalDate> list = new ArrayList<>();
      for (JsonNode date : dates) {
        list.add(LocalDate.parse(date.asString()));
      }
      return EventDays.of(list);
    }
    JsonNode end = generated.path("endDate");
    return EventDays.range(
        LocalDate.parse(generated.get("startDate").asString()),
        end.isString() ? LocalDate.parse(end.asString()) : null);
  }

  /**
   * Number of nights of the setup period, or 0 when the setup has no usable period. Night {@code n}
   * is the evening of day {@code n}; on days apart a night before a gap is not slept at the event
   * ({@link EventDays#nightAfter}) and {@link #lodgingNights} leaves it out.
   */
  public static int nightCount(JsonNode setup) {
    int days = period(setup).count();
    return days > 1 ? days - 1 : 0;
  }

  /**
   * Nights (1-based, night {@code n} is the evening of day {@code n}) one participant sleeps over,
   * in order. The one rule for the summary's lodging rows (DEC-073), the group leader's {@code
   * lodgingNights} (DEC-083) and rooms (DEC-085 §6).
   *
   * <ul>
   *   <li>Someone who checked {@code NO_LODGING} sleeps no night (DEC-074 Follow-up 2026-11-17).
   *   <li>A full attendee sleeps every night; a worship-only attendee none.
   *   <li>A RANGE-mode partial attendee sleeps the nights of {@link #nights(List, Answers)}.
   *   <li>A DAYS- or DAY_SLOTS-mode partial attendee comes day by day and sleeps none (#1328).
   *   <li>Another partial attendee sleeps the nights chosen in {@code LODGING}; the question is
   *       optional, so no answer is no night.
   * </ul>
   *
   * Null means unknown: the setup has no period, or a partial attendee has no usable range (RANGE)
   * or no visible {@code LODGING} question. Nights outside the period are dropped.
   */
  public static List<Integer> lodgingNights(
      JsonNode setup, String kind, Answers slots, LodgingAnswers answers) {
    int count = nightCount(setup);
    if (count == 0) {
      return null;
    }
    List<Integer> nights = lodgingNights(setup, kind, slots, answers, count);
    if (nights == null) {
      return null;
    }
    EventDays period = period(setup);
    return nights.stream().filter(period::nightAfter).toList();
  }

  private static List<Integer> lodgingNights(
      JsonNode setup, String kind, Answers slots, LodgingAnswers answers, int count) {
    if (home(answers.noLodging()) || WORSHIP_ONLY.equals(kind)) {
      return List.of();
    }
    List<Integer> out = new ArrayList<>();
    if (!PARTIAL.equals(kind)) {
      for (int night = 1; night <= count; night++) {
        out.add(night);
      }
      return out;
    }
    if (mode(setup) == FormSetup.Mode.DAYS || mode(setup) == FormSetup.Mode.DAY_SLOTS) {
      return out;
    }
    if (mode(setup) == FormSetup.Mode.RANGE) {
      List<Integer> range = nights(FormSetup.columns(setup), slots);
      if (range == null) {
        return null;
      }
      range.stream().filter(night -> night >= 1 && night <= count).forEach(out::add);
      return out;
    }
    if (!answers.lodgingAsked()) {
      return null;
    }
    JsonNode ids = answers.lodging() == null ? null : answers.lodging().get("optionIds");
    Set<Integer> chosen = new HashSet<>();
    if (ids != null && ids.isArray()) {
      for (JsonNode id : ids) {
        if (id.isString() && id.asString().startsWith("opt_n")) {
          try {
            chosen.add(Integer.parseInt(id.asString().substring(5)));
          } catch (NumberFormatException exception) {
            // Not a night option.
          }
        }
      }
    }
    for (int night = 1; night <= count; night++) {
      if (chosen.contains(night)) {
        out.add(night);
      }
    }
    return out;
  }

  private static boolean home(JsonNode noLodging) {
    JsonNode ids = noLodging == null ? null : noLodging.get("optionIds");
    if (ids == null || !ids.isArray()) {
      return false;
    }
    for (JsonNode id : ids) {
      if (id.isString() && FormPreset.NO_LODGING.equals(id.asString())) {
        return true;
      }
    }
    return false;
  }

  private static String optionId(JsonNode answer) {
    JsonNode id = answer == null ? null : answer.get("optionId");
    return id != null && id.isString() ? id.asString() : null;
  }

  /**
   * Slot ids the participant attends, in slot order. A full attendee attends every slot. A partial
   * or worship-only attendee attends the slots chosen in {@code mealsAnswer}; ids that are not a
   * slot are dropped. Null means unknown: not full, and no {@code MEALS} answer (the question is
   * off, or the application came before it).
   */
  static List<String> attended(List<Day> days, boolean full, JsonNode mealsAnswer) {
    Set<String> chosen = null;
    if (!full) {
      if (mealsAnswer == null || !mealsAnswer.path("optionIds").isArray()) {
        return null;
      }
      chosen = new HashSet<>();
      for (JsonNode id : mealsAnswer.get("optionIds")) {
        if (id.isString()) {
          chosen.add(id.asString());
        }
      }
    }
    List<String> out = new ArrayList<>();
    for (Day day : days) {
      for (Slot slot : day.slots()) {
        if (chosen == null || chosen.contains(slot.optionId())) {
          out.add(slot.optionId());
        }
      }
    }
    return out;
  }
}
