package app.scene.event.lifecycle;

import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;

/**
 * The days of an event (#1324). Day {@code n} (from 1) is the {@code n}th event date. Most events
 * run every day from the start date to the end date, and store only those two. An event on days
 * apart (1월 9·10일과 17일) stores its dates too ({@code events.event_dates}), and its day 3 is 17일, so
 * the schedule, the setup's meal and worship columns, 날마다 도착·귀가 and the board follow those days
 * only. Every place that turns a day number into a date, or counts the days, asks here.
 *
 * <p>{@code dates} is null for an event on every day of its period. Otherwise it holds two or more
 * dates in order, the first the start date and the last the end date, with at least one day left
 * out between them.
 */
public final class EventDays {

  /** A period longer than this is not an event period; it gives no days. */
  public static final int DAYS_MAX = 366;

  private static final EventDays NONE = new EventDays(null, null, null);

  private final LocalDate start;
  private final LocalDate end;
  private final List<LocalDate> dates;

  private EventDays(LocalDate start, LocalDate end, List<LocalDate> dates) {
    this.start = start;
    this.end = end;
    this.dates = dates;
  }

  /** No dates yet. */
  public static EventDays none() {
    return NONE;
  }

  /**
   * Every day from {@code start} to {@code end}. A null start gives no days, a null end the start
   * alone.
   */
  public static EventDays range(LocalDate start, LocalDate end) {
    if (start == null) {
      return NONE;
    }
    return new EventDays(start, end == null ? start : end, null);
  }

  /**
   * The days of a stored event: {@code stored} is {@code events.event_dates} as {@code
   * 2027-01-09,2027-01-10,2027-01-17}, or null for every day from {@code start} to {@code end}.
   */
  public static EventDays of(LocalDate start, LocalDate end, String stored) {
    if (stored == null || stored.isBlank() || start == null) {
      return range(start, end);
    }
    List<LocalDate> parsed = new ArrayList<>();
    for (String part : stored.split(",")) {
      parsed.add(LocalDate.parse(part.strip()));
    }
    return of(parsed);
  }

  /**
   * The days of a list of dates in any order; a date twice counts once. A list that covers every
   * day between its first and last date reads as {@link #range}.
   */
  public static EventDays of(List<LocalDate> dates) {
    if (dates == null || dates.isEmpty()) {
      return NONE;
    }
    List<LocalDate> sorted = dates.stream().distinct().sorted().toList();
    LocalDate first = sorted.getFirst();
    LocalDate last = sorted.getLast();
    if (ChronoUnit.DAYS.between(first, last) + 1 == sorted.size()) {
      return new EventDays(first, last, null);
    }
    return new EventDays(first, last, sorted);
  }

  public LocalDate start() {
    return start;
  }

  public LocalDate end() {
    return end;
  }

  /** True with no start date. */
  public boolean isEmpty() {
    return start == null;
  }

  /** True for an event on days apart. */
  public boolean apart() {
    return dates != null;
  }

  /** Number of event days; 0 without dates or for a period longer than {@link #DAYS_MAX}. */
  public int count() {
    if (start == null) {
      return 0;
    }
    if (dates != null) {
      return dates.size();
    }
    long count = ChronoUnit.DAYS.between(start, end) + 1;
    return count < 1 || count > DAYS_MAX ? 0 : (int) count;
  }

  /**
   * Date of day {@code day} (from 1). Past the last day it keeps counting from the last date, so a
   * day number a shorter period no longer holds still gets a date, as it did before #1324.
   */
  public LocalDate date(int day) {
    if (start == null) {
      return null;
    }
    if (dates == null) {
      return start.plusDays(day - 1L);
    }
    if (day < 1) {
      return start.plusDays(day - 1L);
    }
    if (day > dates.size()) {
      return end.plusDays(day - (long) dates.size());
    }
    return dates.get(day - 1);
  }

  /** The day number of {@code date}, or 0 when it is not an event day. */
  public int dayOf(LocalDate date) {
    if (start == null || date == null) {
      return 0;
    }
    if (dates == null) {
      if (date.isBefore(start) || date.isAfter(end)) {
        return 0;
      }
      return (int) ChronoUnit.DAYS.between(start, date) + 1;
    }
    int index = dates.indexOf(date);
    return index < 0 ? 0 : index + 1;
  }

  /** True when {@code date} is an event day. */
  public boolean contains(LocalDate date) {
    return dayOf(date) > 0;
  }

  /** The first event day on or after {@code date}, or null when none is left. */
  public LocalDate nextOnOrAfter(LocalDate date) {
    if (start == null) {
      return null;
    }
    if (!date.isAfter(start)) {
      return start;
    }
    if (date.isAfter(end)) {
      return null;
    }
    if (dates == null) {
      return date;
    }
    for (LocalDate candidate : dates) {
      if (!candidate.isBefore(date)) {
        return candidate;
      }
    }
    return null;
  }

  /**
   * True when the night after day {@code night} is spent at the event: the next day is the next
   * calendar day. On days apart, 10일 and 17일 have no night between them.
   */
  public boolean nightAfter(int night) {
    if (night < 1 || night >= count()) {
      return false;
    }
    return dates == null || date(night).plusDays(1).equals(date(night + 1));
  }

  /** Every event day in order. */
  public List<LocalDate> all() {
    int count = count();
    List<LocalDate> out = new ArrayList<>(count);
    for (int day = 1; day <= count; day++) {
      out.add(date(day));
    }
    return out;
  }

  /** The dates of an event on days apart, null for one on every day: the API's {@code dates}. */
  public List<LocalDate> apartDates() {
    return dates;
  }

  /** {@code events.event_dates} to write: {@code {2027-01-09,...}}, or null for every day. */
  public String stored() {
    if (dates == null) {
      return null;
    }
    StringBuilder out = new StringBuilder("{");
    for (int index = 0; index < dates.size(); index++) {
      if (index > 0) {
        out.append(',');
      }
      out.append(dates.get(index));
    }
    return out.append('}').toString();
  }

  /** The same days moved by {@code days} (날짜 옮기기 #916, 복사 DEC-115). */
  public EventDays shift(long days) {
    if (start == null) {
      return NONE;
    }
    if (dates == null) {
      return new EventDays(start.plusDays(days), end.plusDays(days), null);
    }
    return new EventDays(
        start.plusDays(days),
        end.plusDays(days),
        dates.stream().map(d -> d.plusDays(days)).toList());
  }

  @Override
  public boolean equals(Object other) {
    return other instanceof EventDays that
        && Objects.equals(start, that.start)
        && Objects.equals(end, that.end)
        && Objects.equals(dates, that.dates);
  }

  @Override
  public int hashCode() {
    return Objects.hash(start, end, dates);
  }

  @Override
  public String toString() {
    return dates == null ? start + ".." + end : dates.toString();
  }
}
