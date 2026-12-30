package app.scene.event.ask;

import app.scene.event.aicontext.EventContext;
import app.scene.event.aicontext.PrivateLabels;
import app.scene.event.application.ApplicationTable;
import app.scene.event.application.ApplicationTable.Column;
import app.scene.event.application.ApplicationTable.Slot;
import app.scene.event.ask.AskModel.Item;
import app.scene.event.ask.AskModel.Question;
import app.scene.event.checkin.CheckInService.Standing;
import app.scene.event.lifecycle.EventDays;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Supplier;
import tools.jackson.databind.JsonNode;

/**
 * The event as one ask sees it: what is read once and shared by the request to the model and the
 * search, and the short ids of this request. Only what the asker may read is in it.
 */
final class AskScene {

  /** A question with more options than this is left out: it does not divide people usefully. */
  private static final int OPTIONS_MAX = 30;

  private static final int QUESTIONS_MAX = 30;

  /** Answered through {@code MOMENT}. */
  private static final List<String> ATTENDANCE =
      List.of("ATTENDANCE", "ARRIVAL_SLOT", "DEPARTURE_SLOT", "MEALS");

  final AskAccess access;
  final AskReads reads;

  /** {@code s1}, {@code t1} → the row. */
  final Map<String, UUID> scheduleIds = new LinkedHashMap<>();

  final Map<String, UUID> taskIds = new LinkedHashMap<>();
  final List<Item> schedule = new ArrayList<>();
  final List<Item> tasks = new ArrayList<>();

  /** What the answer was made of: one who may no longer read these does not see it again. */
  final Set<AskArea> used = EnumSet.noneOf(AskArea.class);

  private ApplicationTable table;
  private List<Standing> people;

  AskScene(AskAccess access, AskReads reads) {
    this.access = access;
    this.reads = reads;
    if (access.sees(AskArea.SCHEDULE)) {
      for (EventContext.Line line :
          reads.context().scheduleLines(access.actorId(), access.eventId())) {
        String id = "s" + (schedule.size() + 1);
        scheduleIds.put(id, line.id());
        schedule.add(new Item(id, line.text()));
      }
    }
    if (access.sees(AskArea.TASKS)) {
      for (EventContext.Line line :
          reads.context().taskLines(access.actorId(), access.eventId(), access.team(), null)) {
        String id = "t" + (tasks.size() + 1);
        taskIds.put(id, line.id());
        tasks.add(new Item(id, line.text()));
      }
    }
  }

  /** {@code d1} → {@code 1월 22일 (금)}. */
  List<Item> days() {
    EventDays days = access.event().days();
    List<Item> out = new ArrayList<>();
    for (int day = 1; day <= days.count(); day++) {
      out.add(new Item("d" + day, AskWords.date(days.date(day))));
    }
    return out;
  }

  /** The day {@code d1} names, 1-based, or 0. */
  int day(String id) {
    for (int day = 1; day <= access.event().days().count(); day++) {
      if (("d" + day).equals(id)) {
        return day;
      }
    }
    return 0;
  }

  LocalDate date(int day) {
    return access.event().days().date(day);
  }

  /** Everyone on the roster, for one who reads 참가 현황 or the desk. */
  List<Standing> people() {
    require(access.sees(AskArea.DESK) ? AskArea.DESK : AskArea.PEOPLE);
    if (people == null) {
      people = reads.checkIns().standings(access.actorId(), access.eventId());
    }
    return people;
  }

  /** 참가 현황 without contacts. Stops for one who may not read it. */
  ApplicationTable table() {
    require(AskArea.PEOPLE);
    if (table == null) {
      table =
          allowed(
              AskArea.PEOPLE,
              () -> reads.table().readWithoutContacts(access.actorId(), access.eventId()));
    }
    return table;
  }

  /** The slots people attend, {@code m1} → 1월 22일 (금) 저녁. */
  List<Item> moments() {
    List<Item> out = new ArrayList<>();
    for (Slot slot : slots()) {
      out.add(new Item("m" + (out.size() + 1), slot.dayLabel() + " " + slot.label()));
    }
    return out;
  }

  List<Slot> slots() {
    return access.sees(AskArea.PEOPLE) && table().slots() != null ? table().slots() : List.of();
  }

  /** The choice questions people are found by, {@code q1} with {@code o1}…. */
  List<Question> questions() {
    List<Question> out = new ArrayList<>();
    for (Column column : columns()) {
      List<Item> options = new ArrayList<>();
      for (JsonNode option : column.config().path("options")) {
        options.add(new Item("o" + (options.size() + 1), option.path("label").asString("")));
      }
      out.add(new Question("q" + (out.size() + 1), column.label(), options));
    }
    return out;
  }

  /** The question {@code q1} names, or null. */
  Column column(String id) {
    List<Column> columns = columns();
    for (int i = 0; i < columns.size(); i++) {
      if (("q" + (i + 1)).equals(id)) {
        return columns.get(i);
      }
    }
    return null;
  }

  private List<Column> columns() {
    if (!access.sees(AskArea.PEOPLE)) {
      return List.of();
    }
    return table().columns().stream()
        .filter(column -> !column.hidden() && !column.contact())
        .filter(column -> column.config() != null && column.config().path("options").isArray())
        .filter(column -> column.config().get("options").size() <= OPTIONS_MAX)
        .filter(column -> !column.config().get("options").isEmpty())
        .filter(column -> column.presetKey() == null || !ATTENDANCE.contains(column.presetKey()))
        .filter(column -> !PrivateLabels.contains(column.label()))
        .limit(QUESTIONS_MAX)
        .toList();
  }

  void require(AskArea area) {
    access.require(area);
    used.add(area);
  }

  /** What a service answers, or the refusal sentence when it says no. */
  <T> T allowed(AskArea area, Supplier<T> read) {
    T out = EventContext.ifAllowed(read);
    if (out == null) {
      throw AskAccess.denied(area);
    }
    return out;
  }
}
