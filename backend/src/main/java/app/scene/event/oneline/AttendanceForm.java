package app.scene.event.oneline;

import app.scene.event.form.FieldDefinition;
import app.scene.event.form.FormSetup;
import app.scene.event.form.MealSlots;
import app.scene.event.group.GroupService;
import app.scene.event.lifecycle.EventDays;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;
import java.util.UUID;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.JsonNodeFactory;
import tools.jackson.databind.node.ObjectNode;

/**
 * 참석 of one event as "from when to when" (DEC-179). A form asks it in slots (RANGE and DAY_SLOTS)
 * or days (DAYS); {@link #moments} are those units in order, and {@link #edit} writes a new span
 * back as the form's own answers. An older form that asks for clock times (SLOTS), one without 부분
 * 참석, or one without the question cannot say a span: it is not {@link #editable}, and the moments
 * are the event's days, which still tell a vehicle that no longer fits.
 */
final class AttendanceForm {

  private static final JsonNodeFactory NODES = JsonNodeFactory.instance;
  private static final String FULL_OPTION = "opt_full";
  private static final String PARTIAL_OPTION = "opt_partial";
  private static final String WEEKDAYS = "월화수목금토일";

  /**
   * One slot or day. {@code id} is what the model and the screen say ({@code d2_dinner}, {@code
   * d2}), {@code word} the slot's name, empty for a day, and {@code start} its usual start, null
   * for a day.
   */
  record Moment(String id, int day, LocalDate date, String word, LocalTime start) {}

  /**
   * Where one person is: indexes into {@link #moments} in order, null when unknown, the nights they
   * sleep over, null when unknown, and the words for the screen.
   */
  record State(String kind, List<Integer> at, List<Integer> nights, String label) {

    Integer first() {
      return at == null || at.isEmpty() ? null : at.getFirst();
    }

    Integer last() {
      return at == null || at.isEmpty() ? null : at.getLast();
    }
  }

  private final JsonNode setup;
  private final List<MealSlots.Day> days;
  private final Map<String, FieldDefinition> presets;
  private final List<Moment> moments;
  private final Map<String, Integer> index = new HashMap<>();
  private final boolean byDay;
  private final boolean editable;
  private final boolean monthNeeded;

  private AttendanceForm(
      JsonNode setup,
      List<MealSlots.Day> days,
      Map<String, FieldDefinition> presets,
      EventDays period) {
    this.setup = setup;
    this.days = days;
    this.presets = presets;
    FormSetup.Mode mode = MealSlots.mode(setup);
    boolean slots = mode == FormSetup.Mode.RANGE || mode == FormSetup.Mode.DAY_SLOTS;
    this.editable = partialShown() && !days.isEmpty() && spanAsked(mode);
    this.byDay = !(editable && slots);
    this.moments = byDay ? dayMoments(period) : slotMoments();
    for (int i = 0; i < moments.size(); i++) {
      index.put(moments.get(i).id(), i);
    }
    this.monthNeeded =
        moments.stream().map(moment -> moment.date().getDayOfMonth()).distinct().count()
            < moments.stream().map(Moment::date).distinct().count();
  }

  static AttendanceForm of(
      JsonNode setup, List<MealSlots.Day> days, List<FieldDefinition> fields, EventDays period) {
    Map<String, FieldDefinition> presets = new HashMap<>();
    for (FieldDefinition field : fields) {
      if (field.isPreset() && !field.hidden()) {
        presets.put(field.presetKey(), field);
      }
    }
    return new AttendanceForm(setup, days, presets, period);
  }

  /** Whether a new span can be written as the form's answers. */
  boolean editable() {
    return editable;
  }

  /** Why {@link #edit} cannot be used, for the screen. */
  String whyNot() {
    return partialShown() ? "참석은 신청서에서 고쳐 주세요." : "신청서에 부분 참석이 없어요.";
  }

  List<Moment> moments() {
    return moments;
  }

  /** The shown question the form setup made for {@code presetKey}, or null. */
  FieldDefinition preset(String presetKey) {
    return presets.get(presetKey);
  }

  /** The index of a moment id, or null when the form has no such moment. */
  Integer indexOf(String id) {
    return id == null ? null : index.get(id);
  }

  /** What {@code answers} say about 참석, by the rules the summary and the boards use. */
  State state(Map<UUID, JsonNode> answers) {
    JsonNode attendance = answer(answers, "ATTENDANCE");
    String option =
        attendance != null && attendance.path("optionId").isString()
            ? attendance.get("optionId").asString()
            : null;
    String kind = GroupService.attendance(presets.containsKey("ATTENDANCE"), option);
    MealSlots.Answers given =
        new MealSlots.Answers(
            answer(answers, "MEALS"),
            answer(answers, "ARRIVAL_SLOT"),
            answer(answers, "DEPARTURE_SLOT"));
    List<Integer> at = at(kind, given);
    List<Integer> nights =
        MealSlots.lodgingNights(
            setup,
            kind,
            given,
            new MealSlots.LodgingAnswers(
                presets.containsKey("LODGING"),
                answer(answers, "LODGING"),
                answer(answers, "NO_LODGING")));
    return new State(kind, at, nights, label(kind, option, at));
  }

  /**
   * The answers that make the person attend from {@code from} to {@code to}. Someone who skips days
   * in between keeps skipping them. The whole event is the form's 전체 참석. Only for an {@link
   * #editable} form.
   */
  Map<UUID, JsonNode> edit(State now, int from, int to) {
    TreeSet<Integer> next = new TreeSet<>();
    boolean gaps =
        now.at() != null && !now.at().isEmpty() && now.last() - now.first() + 1 != now.at().size();
    for (int i = from; i <= to; i++) {
      if (!gaps || i == from || i == to || now.at().contains(i)) {
        next.add(i);
      }
    }
    Map<UUID, JsonNode> changes = new LinkedHashMap<>();
    if (next.size() == moments.size()) {
      changes.put(presets.get("ATTENDANCE").fieldId(), option(FULL_OPTION));
      return changes;
    }
    changes.put(presets.get("ATTENDANCE").fieldId(), option(PARTIAL_OPTION));
    if (MealSlots.mode(setup) == FormSetup.Mode.RANGE) {
      changes.put(presets.get("ARRIVAL_SLOT").fieldId(), option(optionId(from)));
      changes.put(presets.get("DEPARTURE_SLOT").fieldId(), option(optionId(to)));
      return changes;
    }
    ObjectNode chosen = NODES.objectNode();
    ArrayNode ids = chosen.putArray("optionIds");
    next.forEach(i -> ids.add(optionId(i)));
    changes.put(presets.get("MEALS").fieldId(), chosen);
    return changes;
  }

  /** {@code 23일(토) 저녁}, or {@code 23일(토)} for a day. The month only when days repeat. */
  String word(int at) {
    Moment moment = moments.get(at);
    LocalDate date = moment.date();
    String day =
        (monthNeeded ? date.getMonthValue() + "월 " : "")
            + date.getDayOfMonth()
            + "일("
            + WEEKDAYS.charAt(date.getDayOfWeek().getValue() - 1)
            + ")";
    return moment.word().isEmpty() ? day : day + " " + moment.word();
  }

  private String label(String kind, String option, List<Integer> at) {
    if (MealSlots.FULL.equals(kind)) {
      return "전체 참석";
    }
    FieldDefinition question = presets.get("ATTENDANCE");
    FieldDefinition.Option chosen =
        question == null || option == null ? null : question.option(option);
    String own = chosen == null ? "부분 참석" : chosen.label();
    return !MealSlots.PARTIAL.equals(kind) || at == null || at.isEmpty() ? own : span(at, own);
  }

  /** {@code 23일(토) 저녁부터}; {@code gaps} is the word for slots with gaps between them. */
  String span(List<Integer> at, String gaps) {
    int first = at.getFirst();
    int last = at.getLast();
    if (last - first + 1 != at.size()) {
      return byDay ? String.join(", ", at.stream().map(this::word).toList()) : gaps;
    }
    if (at.size() == moments.size()) {
      return "전체 참석";
    }
    if (first == last) {
      return word(first);
    }
    if (last == moments.size() - 1) {
      return word(first) + "부터";
    }
    return first == 0 ? word(last) + "까지" : word(first) + "부터 " + word(last) + "까지";
  }

  private List<Integer> at(String kind, MealSlots.Answers given) {
    if (MealSlots.FULL.equals(kind)) {
      List<Integer> all = new ArrayList<>();
      for (int i = 0; i < moments.size(); i++) {
        all.add(i);
      }
      return all;
    }
    if (days.isEmpty()) {
      return null;
    }
    List<String> attended = MealSlots.attended(setup, days, kind, given);
    if (attended == null) {
      return null;
    }
    TreeSet<Integer> at = new TreeSet<>();
    for (String slot : attended) {
      Integer found = byDay ? index.get("d" + MealSlots.day(slot)) : index.get(id(slot));
      if (found != null) {
        at.add(found);
      }
    }
    return List.copyOf(at);
  }

  private boolean partialShown() {
    FieldDefinition question = presets.get("ATTENDANCE");
    if (question == null) {
      return false;
    }
    FieldDefinition.Option partial = question.option(PARTIAL_OPTION);
    FieldDefinition.Option full = question.option(FULL_OPTION);
    return partial != null && !partial.hidden() && full != null && !full.hidden();
  }

  private boolean spanAsked(FormSetup.Mode mode) {
    return switch (mode) {
      case RANGE -> presets.containsKey("ARRIVAL_SLOT") && presets.containsKey("DEPARTURE_SLOT");
      case DAYS, DAY_SLOTS -> presets.containsKey("MEALS");
      default -> false;
    };
  }

  /** The slots every question about them offers: one the operator hid cannot be answered. */
  private List<Moment> slotMoments() {
    List<Moment> out = new ArrayList<>();
    for (MealSlots.Day day : days) {
      for (MealSlots.Slot slot : day.slots()) {
        if (offered(slot.optionId())) {
          out.add(
              new Moment(
                  id(slot.optionId()),
                  day.day(),
                  day.date(),
                  slot.label(),
                  LocalTime.parse(slot.start())));
        }
      }
    }
    return List.copyOf(out);
  }

  private List<Moment> dayMoments(EventDays period) {
    List<Moment> out = new ArrayList<>();
    if (editable) {
      for (MealSlots.Day day : days) {
        if (offered(MealSlots.dayOptionId(day.day()))) {
          out.add(new Moment("d" + day.day(), day.day(), day.date(), "", null));
        }
      }
      return List.copyOf(out);
    }
    for (int day = 1; day <= period.count(); day++) {
      out.add(new Moment("d" + day, day, period.date(day), "", null));
    }
    return List.copyOf(out);
  }

  private boolean offered(String optionId) {
    List<String> asking =
        MealSlots.mode(setup) == FormSetup.Mode.RANGE
            ? List.of("ARRIVAL_SLOT", "DEPARTURE_SLOT")
            : List.of("MEALS");
    for (String key : asking) {
      FieldDefinition.Option option = presets.get(key).option(optionId);
      if (option == null || option.hidden()) {
        return false;
      }
    }
    return true;
  }

  private JsonNode answer(Map<UUID, JsonNode> answers, String presetKey) {
    FieldDefinition field = presets.get(presetKey);
    return field == null ? null : answers.get(field.fieldId());
  }

  private String optionId(int at) {
    return "opt_" + moments.get(at).id();
  }

  private static String id(String optionId) {
    return optionId.substring("opt_".length());
  }

  private static ObjectNode option(String optionId) {
    return NODES.objectNode().put("optionId", optionId);
  }
}
