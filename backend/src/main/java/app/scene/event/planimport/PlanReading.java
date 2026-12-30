package app.scene.event.planimport;

import app.scene.event.EventType;
import app.scene.event.form.importer.FormImportModel;
import app.scene.event.form.importer.ImportedForm;
import app.scene.event.lifecycle.EventDays;
import app.scene.event.lifecycle.EventWords;
import app.scene.event.notice.polish.ContactMask;
import app.scene.event.schedule.ScheduleService;
import app.scene.event.schedule.paste.PasteRows;
import java.time.DateTimeException;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

/**
 * The code's check of one plan the model reads (DEC-191): what comes out can be saved as the app
 * saves it, or is left out. It holds the event's first day, so a task's date becomes "N days
 * before", and it never guesses: a time that cannot be read is null. A phone number or email the
 * screen did not cover is taken out of every text.
 */
final class PlanReading {

  static final int NAME_MAX = 200;
  static final int PLACE_MAX = 200;
  static final int PURPOSE_MAX = 200;
  static final int AUDIENCE_MAX = 100;
  static final long BUDGET_MAX = 10_000_000_000L;
  static final int TITLE_MAX = 100;
  static final int ROW_PLACE_MAX = 100;
  static final int NOTE_MAX = 500;
  static final int ROWS_MAX = ScheduleService.ADD_ALL_MAX;
  static final int TASKS_MAX = 60;
  static final int BEFORE_MAX = 400;
  static final int AFTER_MAX = 180;

  /** {@code startDate} is null when the plan has none; {@code days} is 0 when it cannot be told. */
  record Info(
      String name,
      EventType eventType,
      LocalDate startDate,
      int days,
      String place,
      String purpose,
      String audience,
      Long budgetWon) {}

  /** {@code startTime} is null when the plan has no time: the operator puts it in. */
  record Row(
      int day,
      String startTime,
      String endTime,
      String title,
      String place,
      String note,
      String category,
      Integer page) {}

  /** {@code daysBefore} the first day; negative after it, null when the plan has no date. */
  record Task(String title, String note, Integer daysBefore, Integer page) {}

  /** {@code page}: where its first question is. */
  record Form(String notice, List<ImportedForm.Question> questions, Integer page) {}

  private final int pages;
  private final LocalDate today;
  private final List<FormImportModel.Question> questions = new ArrayList<>();
  private String formNotice = "";
  private Integer formPage;
  private LocalDate start;
  private int day = 1;
  private int rows;
  private int tasks;

  PlanReading(int pages, LocalDate today) {
    this.pages = pages;
    this.today = today;
  }

  int rows() {
    return rows;
  }

  int tasks() {
    return tasks;
  }

  int questions() {
    return questions.size();
  }

  Info info(EventPlanModel.Info raw) {
    formNotice = raw.formNotice() == null ? "" : raw.formNotice();
    start = date(raw.startDate());
    LocalDate end = date(raw.endDate());
    if (start != null && start.getYear() == 0) {
      // Month and day only: the next time they come.
      LocalDate next = start.withYear(today.getYear());
      LocalDate from = next.isBefore(today) ? start.withYear(today.getYear() + 1) : next;
      end = end == null ? null : from.plusDays(ChronoUnit.DAYS.between(start, end));
      start = from;
    }
    int days = raw.days() == null ? 0 : raw.days();
    if (start != null && end != null && !end.isBefore(start)) {
      days = (int) Math.min(ChronoUnit.DAYS.between(start, end) + 1, EventDays.DAYS_MAX + 1L);
    }
    long budget = raw.budgetWon() == null ? 0 : raw.budgetWon();
    return new Info(
        line(raw.name(), NAME_MAX),
        type(raw.eventType()),
        start,
        days >= 1 && days <= EventDays.DAYS_MAX ? days : 0,
        line(raw.place(), PLACE_MAX),
        line(raw.purpose(), PURPOSE_MAX),
        line(raw.audience(), AUDIENCE_MAX),
        budget > 0 && budget <= BUDGET_MAX ? budget : null);
  }

  Optional<Row> row(EventPlanModel.Row raw) {
    String title = line(raw.title(), TITLE_MAX);
    if (raw.day() != null && raw.day() >= 1 && raw.day() <= EventDays.DAYS_MAX) {
      day = raw.day();
    }
    if (title.isEmpty() || rows == ROWS_MAX) {
      return Optional.empty();
    }
    rows++;
    String startTime = PasteRows.time(text(raw.startTime()));
    String endTime = PasteRows.time(text(raw.endTime()));
    boolean ends = startTime != null && endTime != null && endTime.compareTo(startTime) > 0;
    return Optional.of(
        new Row(
            day,
            startTime,
            // Past midnight the item has no end here, as in the timetable paste.
            ends ? endTime : null,
            title,
            orNull(line(raw.place(), ROW_PLACE_MAX)),
            orNull(line(raw.note(), NOTE_MAX)),
            PasteRows.category(raw.category()),
            page(raw.page())));
  }

  Optional<Task> task(EventPlanModel.Todo raw) {
    String title = line(raw.title(), TITLE_MAX);
    if (title.isEmpty() || tasks == TASKS_MAX) {
      return Optional.empty();
    }
    tasks++;
    return Optional.of(
        new Task(title, orNull(line(raw.note(), NOTE_MAX)), daysBefore(raw), page(raw.page())));
  }

  void question(EventPlanModel.Question raw) {
    if (questions.isEmpty()) {
      formPage = page(raw.page());
    }
    questions.add(raw.question());
  }

  /** The application form, or empty when the plan has nothing about one. */
  Optional<Form> form() {
    // Which 또래 word the event asks follows its kind, and the screen knows that: any written answer.
    ImportedForm checked =
        ImportedForm.check(
            new FormImportModel.Reply(formNotice, questions, 0, 0),
            EventWords.Cohort.GRADE,
            PlanReading::covered);
    return checked.questions().isEmpty() && checked.notice().isEmpty()
        ? Optional.empty()
        : Optional.of(new Form(checked.notice(), checked.questions(), formPage));
  }

  private Integer daysBefore(EventPlanModel.Todo raw) {
    LocalDate due = date(raw.dueDate());
    Long before = null;
    if (due != null && start != null) {
      if (due.getYear() == 0) {
        // Preparing comes before the event, so a month well after it is of the year before.
        due = due.withYear(start.getYear());
        if (ChronoUnit.DAYS.between(start, due) > AFTER_MAX) {
          due = due.withYear(start.getYear() - 1);
        }
      }
      before = ChronoUnit.DAYS.between(due, start);
    } else if (due == null && raw.daysBefore() != null) {
      before = raw.daysBefore().longValue();
    }
    return before == null || before > BEFORE_MAX || before < -AFTER_MAX ? null : before.intValue();
  }

  private Integer page(Integer raw) {
    return raw != null && raw >= 1 && raw <= pages ? raw : null;
  }

  private static EventType type(String raw) {
    for (EventType type : EventType.values()) {
      if (type.name().equals(text(raw))) {
        return type;
      }
    }
    return EventType.OTHER;
  }

  private static LocalDate date(String raw) {
    try {
      return LocalDate.parse(text(raw));
    } catch (DateTimeException e) {
      return null;
    }
  }

  private static String text(String raw) {
    return raw == null ? "" : raw.strip();
  }

  private static String orNull(String value) {
    return value.isEmpty() ? null : value;
  }

  private static String line(String raw, int max) {
    return cut(covered(text(raw).replaceAll("\\s+", " ")), max);
  }

  private static String covered(String value) {
    return ContactMask.strip(value);
  }

  /** Never through the middle of a label: the screen could not put the name back. */
  private static String cut(String value, int max) {
    return value.length() <= max
        ? value
        : value.substring(0, max).replaceAll("\\[[^\\]]*$", "").strip();
  }
}
