package app.scene.event.schedule;

import app.scene.event.form.FormPreset;
import app.scene.event.lifecycle.EventDays;
import app.scene.event.lifecycle.EventZone;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;

/**
 * Day list and offset times of schedule items in the event zone ({@code +09:00} in Seoul, DEC-081
 * §3, schedule-contract §2, DEC-131).
 */
public final class ScheduleViews {

  /** A longer period gives no day list; event dates are validated where they are written. */
  static final int DAYS_MAX = EventDays.DAYS_MAX;

  private static final DateTimeFormatter OFFSET =
      DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ssXXX");

  private ScheduleViews() {}

  /** {@code days[]} item. */
  public record Day(int day, String date, String dayLabel) {}

  /**
   * Event days: every day from the start date to the end date (the start date alone without an
   * end), or the dates of an event on days apart (#1324).
   */
  static int dayCount(EventDays period) {
    return period.count();
  }

  static List<Day> days(EventDays period) {
    List<Day> out = new ArrayList<>();
    int count = period.count();
    for (int day = 1; day <= count; day++) {
      LocalDate date = period.date(day);
      out.add(new Day(day, date.toString(), FormPreset.dayLabel(date)));
    }
    return out;
  }

  /** Date of {@code day}, or null without a start date. */
  static String date(EventDays period, int day) {
    return period.isEmpty() ? null : period.date(day).toString();
  }

  static boolean endsNextDay(String startTime, String endTime) {
    return endTime != null && endTime.compareTo(startTime) < 0;
  }

  /**
   * The zone an item's times are in: Korea's for a {@code koreaTime} item (#1411), else the
   * event's.
   */
  static ZoneId zone(ZoneId event, boolean koreaTime) {
    return koreaTime ? EventZone.DEFAULT : event;
  }

  static String startsAt(EventDays period, int day, String startTime, ZoneId zone) {
    if (period.isEmpty()) {
      return null;
    }
    return at(period.date(day), startTime, zone);
  }

  static String endsAt(EventDays period, int day, String startTime, String endTime, ZoneId zone) {
    if (period.isEmpty() || endTime == null) {
      return null;
    }
    LocalDate date = period.date(day);
    return at(endsNextDay(startTime, endTime) ? date.plusDays(1) : date, endTime, zone);
  }

  private static String at(LocalDate date, String time, ZoneId zone) {
    return LocalDateTime.of(date, LocalTime.parse(time)).atZone(zone).format(OFFSET);
  }
}
