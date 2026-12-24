package app.scene.event.form;

import app.scene.event.lifecycle.EventDays;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.JsonNodeFactory;
import tools.jackson.databind.node.ObjectNode;

/**
 * The operator's answers on the form setup card (DEC-070). {@link FormPreset} turns them into
 * questions. {@code schedule} has one entry per event day, in date order. {@code middleGroupWord}
 * and {@code cellWord} are what the event calls its two units of 소속 (#1320), null for 중그룹 and 셀.
 * {@code columns} are the slots a day can have (#1320), in time order: 아침·점심·저녁·집회 unless the
 * operator changed them. {@code newcomerOption} adds 새가족 to the first 소속 list (#1320); an event
 * whose church lists its own 새가족 group, or a children's event, turns it off. {@code version} is
 * which rules make the questions ({@link #VERSION}): the current ones on a first save, and the
 * stored ones after it unless a form without applications asks for the current ones.
 */
public record FormSetup(
    boolean gender,
    boolean middleGroup,
    boolean cell,
    List<String> middleGroups,
    List<String> cells,
    boolean partial,
    boolean worshipOnly,
    Mode mode,
    List<Day> schedule,
    boolean groupBus,
    boolean worshipShuttle,
    boolean car,
    boolean publicTransit,
    boolean support,
    boolean partialByTime,
    boolean noLodging,
    boolean roles,
    String middleGroupWord,
    String cellWord,
    List<Column> columns,
    boolean newcomerOption,
    int version) {

  /**
   * The rules a form made now gets (#1384). 1, a stored setup without the key, keeps every
   * condition its questions were made with, since a form with applications cannot change them. 2
   * asks a 카풀 rider and a partial attendee of 카풀 the way back, offers {@code 따로} beside a lone
   * church vehicle, and asks 또래 of 참가자 only while the form asks 구분.
   */
  public static final int VERSION = 2;

  /**
   * Most entries in the middle group or cell list. One more option, {@code 새가족}, may join them, and
   * a question holds at most 50 options.
   */
  public static final int LIST_MAX = 49;

  /** Longest middle group or cell name. */
  public static final int LIST_ITEM_MAX = 50;

  /** Longest unit word or column name. */
  public static final int WORD_MAX = 20;

  /** Most columns a day table has. */
  public static final int COLUMNS_MAX = 6;

  /** The columns every setup had before #1320, and still has unless the operator changes them. */
  public static final List<Column> DEFAULT_COLUMNS =
      List.of(
          new Column("breakfast", null, "BREAKFAST", "08:00"),
          new Column("lunch", null, "LUNCH", "12:00"),
          new Column("dinner", null, "DINNER", "18:00"),
          new Column("worship", null, "WORSHIP", "19:30"));

  /** The kind of each built-in column key; a key of the operator's own is {@code c…}. */
  private static final Map<String, String> BUILT_IN =
      Map.of("breakfast", "BREAKFAST", "lunch", "LUNCH", "dinner", "DINNER", "worship", "WORSHIP");

  private static final Pattern CUSTOM_KEY = Pattern.compile("c[a-z0-9]{1,11}");

  private static final JsonNodeFactory NODES = JsonNodeFactory.instance;

  public FormSetup {
    schedule = List.copyOf(schedule);
    middleGroups = List.copyOf(middleGroups);
    cells = List.copyOf(cells);
    columns = columns == null ? DEFAULT_COLUMNS : List.copyOf(columns);
  }

  /** A setup before #1320: 중그룹·셀 and the four usual columns. */
  public FormSetup(
      boolean gender,
      boolean middleGroup,
      boolean cell,
      List<String> middleGroups,
      List<String> cells,
      boolean partial,
      boolean worshipOnly,
      Mode mode,
      List<Day> schedule,
      boolean groupBus,
      boolean worshipShuttle,
      boolean car,
      boolean publicTransit,
      boolean support,
      boolean partialByTime,
      boolean noLodging,
      boolean roles) {
    this(
        gender,
        middleGroup,
        cell,
        middleGroups,
        cells,
        partial,
        worshipOnly,
        mode,
        schedule,
        groupBus,
        worshipShuttle,
        car,
        publicTransit,
        support,
        partialByTime,
        noLodging,
        roles,
        null,
        null,
        DEFAULT_COLUMNS,
        true,
        1);
  }

  /** The same choices under another version's rules. */
  public FormSetup withVersion(int next) {
    return new FormSetup(
        gender,
        middleGroup,
        cell,
        middleGroups,
        cells,
        partial,
        worshipOnly,
        mode,
        schedule,
        groupBus,
        worshipShuttle,
        car,
        publicTransit,
        support,
        partialByTime,
        noLodging,
        roles,
        middleGroupWord,
        cellWord,
        columns,
        newcomerOption,
        next);
  }

  /** {@code version} of a stored setup: 1 when it was saved before the key existed. */
  public static int version(JsonNode setup) {
    return setup == null ? 1 : setup.path("version").asInt(1);
  }

  /** A setup without the {@code roles} switch (#1303): nobody is asked 구분. */
  public FormSetup(
      boolean gender,
      boolean middleGroup,
      boolean cell,
      List<String> middleGroups,
      List<String> cells,
      boolean partial,
      boolean worshipOnly,
      Mode mode,
      List<Day> schedule,
      boolean groupBus,
      boolean worshipShuttle,
      boolean car,
      boolean publicTransit,
      boolean support,
      boolean partialByTime,
      boolean noLodging) {
    this(
        gender,
        middleGroup,
        cell,
        middleGroups,
        cells,
        partial,
        worshipOnly,
        mode,
        schedule,
        groupBus,
        worshipShuttle,
        car,
        publicTransit,
        support,
        partialByTime,
        noLodging,
        false);
  }

  /**
   * How a partial attendee says which slots they attend (DEC-074). {@code RANGE}: an arrival slot
   * and a departure slot, and every slot between is attended. {@code SLOTS}: each slot is chosen in
   * {@code MEALS}. {@code DAYS} (#1328): for an event people come to day by day, {@code MEALS}
   * lists the event days ({@code opt_d<day>}, never a slot id) and every slot of a chosen day is
   * attended; a partial attendee sleeps no night. No worship-only attendee in this mode. {@code
   * DAY_SLOTS} (DEC-147) is {@code DAYS} with each slot chosen in {@code MEALS} instead of the
   * whole day, so only the chosen slots are attended.
   */
  public enum Mode {
    RANGE,
    SLOTS,
    DAYS,
    DAY_SLOTS
  }

  /**
   * One slot a day can have (#1320). {@code key} is {@code breakfast}, {@code lunch}, {@code
   * dinner}, {@code worship}, or {@code c…} for one the operator added; it is part of the slot's
   * option id, so it stays when the column is renamed. {@code label} is null for the usual word
   * (아침, 점심, 저녁, the event's word for 집회). {@code kind} is BREAKFAST, LUNCH, DINNER or WORSHIP for
   * the four, and MEAL or WORSHIP for the operator's own: a meal is counted in 식수, a WORSHIP slot
   * is not. {@code start} ({@code HH:mm}) is the time a new schedule item of the slot gets, and
   * orders the columns.
   */
  public record Column(String key, String label, String kind, String start) {

    public boolean worship() {
      return "WORSHIP".equals(kind);
    }

    public boolean builtIn() {
      return BUILT_IN.containsKey(key);
    }

    /**
     * The column's word: {@code label}, or the usual word, the 집회 column saying {@code meeting}.
     */
    public String word(String meeting) {
      if (label != null) {
        return label;
      }
      return switch (key) {
        case "breakfast" -> "아침";
        case "lunch" -> "점심";
        case "dinner" -> "저녁";
        case "worship" -> meeting;
        default -> key;
      };
    }
  }

  /** Which columns one event day has, by column key. */
  public record Day(Set<String> on) {

    public Day {
      on = Set.copyOf(on);
    }

    /** A day of the four usual columns. */
    public Day(boolean breakfast, boolean lunch, boolean dinner, boolean worship) {
      this(usual(breakfast, lunch, dinner, worship));
    }

    private static Set<String> usual(
        boolean breakfast, boolean lunch, boolean dinner, boolean worship) {
      Set<String> out = new HashSet<>();
      if (breakfast) out.add("breakfast");
      if (lunch) out.add("lunch");
      if (dinner) out.add("dinner");
      if (worship) out.add("worship");
      return out;
    }

    public boolean has(String key) {
      return on.contains(key);
    }

    public boolean breakfast() {
      return has("breakfast");
    }

    public boolean lunch() {
      return has("lunch");
    }

    public boolean dinner() {
      return has("dinner");
    }

    public boolean worship() {
      return has("worship");
    }

    boolean any() {
      return !on.isEmpty();
    }
  }

  /** True when the day has a WORSHIP column checked. */
  public boolean worshipOn(Day day) {
    return columns.stream().anyMatch(column -> column.worship() && day.has(column.key()));
  }

  /** {@code middleGroupWord}, or 중그룹. */
  public String middleGroupName() {
    return middleGroupWord == null ? "중그룹" : middleGroupWord;
  }

  /** {@code cellWord}, or 셀. */
  public String cellName() {
    return cellWord == null ? "셀" : cellWord;
  }

  /**
   * True when the form asks {@code NO_LODGING} (DEC-074 Follow-up 2026-11-17): the switch is on,
   * the event has a night, and nights come from the range or from full attendance, not from the
   * SLOTS-mode LODGING question.
   */
  public boolean asksNoLodging(int days) {
    return noLodging && days > 1 && (range() || dayByDay() || !asksAttendance());
  }

  /** True when the form asks how the participant attends. */
  public boolean asksAttendance() {
    return partial || worshipOnly;
  }

  /** True when partial attendees give an arrival and a departure slot instead of choosing slots. */
  public boolean range() {
    return mode == Mode.RANGE;
  }

  /** True when partial attendees choose the days they come (#1328). */
  public boolean byDay() {
    return mode == Mode.DAYS;
  }

  /**
   * True when partial attendees come day by day and sleep no night: they choose whole days (#1328)
   * or the slots of each day (DEC-147).
   */
  public boolean dayByDay() {
    return mode == Mode.DAYS || mode == Mode.DAY_SLOTS;
  }

  public boolean anyTransport() {
    return groupBus || worshipShuttle || car || publicTransit || support;
  }

  /**
   * Makes a request body ask partial attendees for their days ({@link Mode#DAYS}, #1336), the way
   * that fits a long event: arrival and departure slots, or slots chosen one by one, list every
   * slot. A day-by-day form has no worship-only attendee (#1328). False, and nothing changed, when
   * the body takes no partial attendee or asks by day already.
   */
  public static boolean askByDay(ObjectNode body) {
    JsonNode attendance = body.get("attendance");
    if (!(attendance instanceof ObjectNode node)
        || !node.path("partial").asBoolean(false)
        || Mode.DAYS.name().equals(node.path("mode").asString(""))) {
      return false;
    }
    node.put("mode", Mode.DAYS.name());
    node.put("worshipOnly", false);
    return true;
  }

  /**
   * A stored setup as a request body for a new day count (#252, DEC-092). Every choice stays. The
   * day table keeps its first day first and its last day last, since those are the arrival and
   * leaving days. Middle days keep their place; a new middle day copies the last stored middle day,
   * or is a full day when there was none. A one-day table, or a table becoming one day, starts from
   * {@link #suggestedDay}. The same rule fits the setup card on the screen.
   */
  public static ObjectNode fitSchedule(JsonNode stored, int days) {
    ObjectNode body = ((ObjectNode) stored).deepCopy();
    body.remove("generatedFor");
    JsonNode old = stored.path("schedule");
    int before = old.isArray() ? old.size() : 0;
    List<Column> columns = columns(stored);
    ArrayNode schedule = body.putArray("schedule");
    for (int index = 0; index < days; index++) {
      JsonNode source = fittedSource(old, before, index, days);
      schedule.add(
          source == null ? dayJson(suggestedDay(index, days), columns) : source.deepCopy());
    }
    return body;
  }

  private static JsonNode fittedSource(JsonNode old, int before, int index, int days) {
    if (before == days) {
      return old.get(index);
    }
    if (before < 2 || days < 2) {
      return null;
    }
    if (index == 0) {
      return old.get(0);
    }
    if (index == days - 1) {
      return old.get(before - 1);
    }
    if (before == 2) {
      return null;
    }
    return old.get(Math.min(index, before - 2));
  }

  /** A usual retreat: arrive for dinner and worship, full days between, leave after lunch. */
  static Day suggestedDay(int index, int days) {
    if (days == 1) {
      return new Day(false, true, true, true);
    }
    if (index == 0) {
      return new Day(false, false, true, true);
    }
    if (index == days - 1) {
      return new Day(true, true, false, false);
    }
    return new Day(true, true, true, true);
  }

  private static ObjectNode dayJson(Day day, List<Column> columns) {
    ObjectNode node = JsonNodeFactory.instance.objectNode();
    for (Column column : columns) {
      node.put(column.key(), day.has(column.key()));
    }
    return node;
  }

  /**
   * The columns of a stored setup, in time order, or {@link #DEFAULT_COLUMNS} when it has none (it
   * was saved before #1320 or never changed them).
   */
  public static List<Column> columns(JsonNode setup) {
    JsonNode node = setup == null ? null : setup.get("columns");
    if (node == null || !node.isArray() || node.isEmpty()) {
      return DEFAULT_COLUMNS;
    }
    try {
      return readColumns(node);
    } catch (RuntimeException exception) {
      return DEFAULT_COLUMNS;
    }
  }

  private static List<Column> readColumns(JsonNode node) {
    if (!node.isArray() || node.isEmpty() || node.size() > COLUMNS_MAX) {
      throw FieldRules.invalid("columns");
    }
    List<Column> out = new ArrayList<>();
    Set<String> keys = new HashSet<>();
    for (JsonNode item : node) {
      JsonNode entry = object(item, "columns");
      only(entry, "columns", "key", "label", "kind", "start");
      String key = text(entry.get("key"), "columns");
      String kind = text(entry.get("kind"), "columns");
      String fixed = BUILT_IN.get(key);
      if (fixed != null ? !fixed.equals(kind) : !CUSTOM_KEY.matcher(key).matches()) {
        throw FieldRules.invalid("columns");
      }
      if (fixed == null && !"MEAL".equals(kind) && !"WORSHIP".equals(kind)) {
        throw FieldRules.invalid("columns");
      }
      if (!keys.add(key)) {
        throw FieldRules.invalid("columns");
      }
      String label = word(entry.get("label"), "columns");
      if (fixed == null && label == null) {
        throw FieldRules.invalid("columns");
      }
      String start = text(entry.get("start"), "columns");
      try {
        start = LocalTime.parse(start).toString();
      } catch (DateTimeParseException exception) {
        throw FieldRules.invalid("columns");
      }
      out.add(new Column(key, label, kind, start));
    }
    out.sort(Comparator.comparing(Column::start));
    return List.copyOf(out);
  }

  private static String text(JsonNode node, String name) {
    if (node == null || !node.isString()) {
      throw FieldRules.invalid(name);
    }
    return node.asString();
  }

  /** A unit word or column name: null when missing or blank. */
  private static String word(JsonNode node, String name) {
    if (node == null || node.isNull()) {
      return null;
    }
    if (!node.isString()) {
      throw FieldRules.invalid(name);
    }
    String text = node.asString().strip();
    if (text.length() > WORD_MAX) {
      throw FieldRules.invalid(name);
    }
    return text.isEmpty() ? null : text;
  }

  /** Days from {@code start} to {@code end}, both included. */
  public static int days(LocalDate start, LocalDate end) {
    return (int) ChronoUnit.DAYS.between(start, end) + 1;
  }

  /**
   * Reads the request body. Every key is required and every switch is a boolean, except the lists
   * below. {@code middleGroups} and {@code cells} are lists of names, empty when missing; blank
   * entries are dropped and repeats kept once. A former {@code newcomer} switch (DEC-070 Follow-up
   * 2026-11-17, replaced the same day) is accepted and ignored, and the next save drops it. {@code
   * schedule} must list exactly {@code days} entries. {@code generatedFor} from an earlier response
   * is accepted and ignored. {@code attendance.mode} may be missing; then {@code fallback} is used
   * (the stored mode, or RANGE for a form without a setup). {@code transport.partialByTime} may be
   * missing too; then {@code fallbackByTime} is used (the stored value, or false). {@code roles}
   * (#1303) may be missing; then {@code fallbackRoles} is used (the stored value, or false). {@code
   * version} is accepted and left to the caller: the result is version 1 until {@link
   * #withVersion}.
   */
  public static FormSetup parse(
      JsonNode body,
      int days,
      Mode fallback,
      boolean fallbackByTime,
      boolean fallbackNoLodging,
      boolean fallbackRoles) {
    if (body == null || !body.isObject()) {
      throw FieldRules.invalid("setup");
    }
    only(
        body,
        "setup",
        "gender",
        "middleGroup",
        "cell",
        "middleGroups",
        "cells",
        "newcomer",
        "attendance",
        "schedule",
        "transport",
        "roles",
        "middleGroupWord",
        "cellWord",
        "columns",
        "newcomerOption",
        "version",
        "generatedFor");
    JsonNode attendance = object(body.get("attendance"), "attendance");
    only(attendance, "attendance", "partial", "worshipOnly", "mode", "noLodging");
    Mode mode = fallback;
    if (attendance.has("mode")) {
      JsonNode node = attendance.get("mode");
      if (!node.isString()) {
        throw FieldRules.invalid("attendance");
      }
      try {
        mode = Mode.valueOf(node.asString());
      } catch (IllegalArgumentException exception) {
        throw FieldRules.invalid("attendance");
      }
    }
    if ((mode == Mode.DAYS || mode == Mode.DAY_SLOTS)
        && flag(attendance, "worshipOnly", "attendance")) {
      // #1328: a day-by-day event has no worship-only attendee.
      throw FieldRules.invalid("attendance");
    }
    JsonNode transport = object(body.get("transport"), "transport");
    only(
        transport,
        "transport",
        "groupBus",
        "worshipShuttle",
        "car",
        "publicTransit",
        "support",
        "partialByTime");
    JsonNode schedule = body.get("schedule");
    if (schedule == null || !schedule.isArray() || schedule.size() != days) {
      throw FieldRules.invalid("schedule");
    }
    JsonNode columnsNode = body.get("columns");
    List<Column> columns =
        columnsNode == null || columnsNode.isNull() ? DEFAULT_COLUMNS : readColumns(columnsNode);
    String[] keys = columns.stream().map(Column::key).toArray(String[]::new);
    List<Day> list = new ArrayList<>();
    for (JsonNode day : schedule) {
      JsonNode entry = object(day, "schedule");
      only(entry, "schedule", keys);
      Set<String> on = new HashSet<>();
      for (String key : keys) {
        // A column added after the day was written is not checked on it.
        if (entry.has(key) && flag(entry, key, "schedule")) {
          on.add(key);
        }
      }
      list.add(new Day(on));
    }
    return new FormSetup(
        flag(body, "gender", "gender"),
        flag(body, "middleGroup", "middleGroup"),
        flag(body, "cell", "cell"),
        names(body.get("middleGroups"), "middleGroups"),
        names(body.get("cells"), "cells"),
        flag(attendance, "partial", "attendance"),
        flag(attendance, "worshipOnly", "attendance"),
        mode,
        list,
        flag(transport, "groupBus", "transport"),
        flag(transport, "worshipShuttle", "transport"),
        flag(transport, "car", "transport"),
        flag(transport, "publicTransit", "transport"),
        flag(transport, "support", "transport"),
        transport.has("partialByTime")
            ? flag(transport, "partialByTime", "transport")
            : fallbackByTime,
        attendance.has("noLodging")
            ? flag(attendance, "noLodging", "attendance")
            : fallbackNoLodging,
        body.has("roles") ? flag(body, "roles", "roles") : fallbackRoles,
        word(body.get("middleGroupWord"), "middleGroupWord"),
        word(body.get("cellWord"), "cellWord"),
        columns,
        // A setup saved before #1320 always offered 새가족.
        !body.has("newcomerOption") || flag(body, "newcomerOption", "newcomerOption"),
        1);
  }

  /**
   * {@code roles} of a stored setup (#1303). A setup saved before the key existed is false, so no
   * 구분 question appears on its own.
   */
  public static boolean roles(JsonNode setup) {
    JsonNode node = setup == null ? null : setup.path("roles");
    return node != null && node.isBoolean() && node.booleanValue();
  }

  /**
   * {@code transport.partialByTime} of a stored setup. A setup saved before the key existed is
   * false, so its vehicle options keep the conditions they were made with.
   */
  public static boolean partialByTime(JsonNode setup) {
    JsonNode node = setup == null ? null : setup.path("transport").path("partialByTime");
    return node != null && node.isBoolean() && node.booleanValue();
  }

  /**
   * {@code attendance.noLodging} of a stored setup. A setup saved before the key existed is false,
   * so no question appears on its own.
   */
  public static boolean noLodging(JsonNode setup) {
    JsonNode node = setup == null ? null : setup.path("attendance").path("noLodging");
    return node != null && node.isBoolean() && node.booleanValue();
  }

  /** {@link #toJson(EventDays)} for every day from {@code start} to {@code end}. */
  public ObjectNode toJson(LocalDate start, LocalDate end) {
    return toJson(EventDays.range(start, end));
  }

  /**
   * The stored and returned JSON. {@code generatedFor} is the event period the questions used, with
   * {@code dates} for an event on days apart (#1324).
   */
  public ObjectNode toJson(EventDays period) {
    ObjectNode out = NODES.objectNode();
    out.put("gender", gender);
    out.put("middleGroup", middleGroup);
    out.put("cell", cell);
    out.put("roles", roles);
    if (version > 1) {
      out.put("version", version);
    }
    // Written only when set, so a setup that keeps 중그룹·셀 and the four columns stays as before.
    if (middleGroupWord != null) {
      out.put("middleGroupWord", middleGroupWord);
    }
    if (cellWord != null) {
      out.put("cellWord", cellWord);
    }
    if (!newcomerOption) {
      out.put("newcomerOption", false);
    }
    if (!columns.equals(DEFAULT_COLUMNS)) {
      ArrayNode list = out.putArray("columns");
      for (Column column : columns) {
        ObjectNode entry = list.addObject();
        entry.put("key", column.key());
        if (column.label() == null) {
          entry.putNull("label");
        } else {
          entry.put("label", column.label());
        }
        entry.put("kind", column.kind());
        entry.put("start", column.start());
      }
    }
    ArrayNode middleGroupList = out.putArray("middleGroups");
    middleGroups.forEach(middleGroupList::add);
    ArrayNode cellList = out.putArray("cells");
    cells.forEach(cellList::add);
    ObjectNode attendance = out.putObject("attendance");
    attendance.put("partial", partial);
    attendance.put("worshipOnly", worshipOnly);
    attendance.put("mode", mode.name());
    attendance.put("noLodging", noLodging);
    ArrayNode days = out.putArray("schedule");
    for (Day day : schedule) {
      days.add(dayJson(day, columns));
    }
    ObjectNode transport = out.putObject("transport");
    transport.put("groupBus", groupBus);
    transport.put("worshipShuttle", worshipShuttle);
    transport.put("car", car);
    transport.put("publicTransit", publicTransit);
    transport.put("support", support);
    transport.put("partialByTime", partialByTime);
    ObjectNode generatedFor = out.putObject("generatedFor");
    generatedFor.put("startDate", period.start().toString());
    generatedFor.put("endDate", period.end().toString());
    if (period.apart()) {
      ArrayNode dates = generatedFor.putArray("dates");
      period.all().forEach(date -> dates.add(date.toString()));
    }
    return out;
  }

  private static JsonNode object(JsonNode node, String name) {
    if (node == null || !node.isObject()) {
      throw FieldRules.invalid(name);
    }
    return node;
  }

  private static boolean flag(JsonNode parent, String key, String name) {
    JsonNode node = parent.get(key);
    if (node == null || !node.isBoolean()) {
      throw FieldRules.invalid(name);
    }
    return node.booleanValue();
  }

  /** A list of names that may be missing (then empty). */
  private static List<String> names(JsonNode node, String name) {
    if (node == null || node.isNull()) {
      return List.of();
    }
    if (!node.isArray()) {
      throw FieldRules.invalid(name);
    }
    Set<String> out = new LinkedHashSet<>();
    for (JsonNode item : node) {
      if (!item.isString()) {
        throw FieldRules.invalid(name);
      }
      String text = item.asString().strip();
      if (text.length() > LIST_ITEM_MAX) {
        throw FieldRules.invalid(name);
      }
      if (!text.isEmpty()) {
        out.add(text);
      }
    }
    if (out.size() > LIST_MAX) {
      throw FieldRules.invalid(name);
    }
    return List.copyOf(out);
  }

  private static void only(JsonNode node, String name, String... keys) {
    Set<String> allowed = Set.of(keys);
    for (String key : node.propertyNames()) {
      if (!allowed.contains(key)) {
        throw FieldRules.invalid(name);
      }
    }
  }
}
