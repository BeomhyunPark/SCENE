package app.scene.event.schedule.paste;

import app.scene.event.lifecycle.EventDays;
import java.time.DateTimeException;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * The code's check of what the model read (DEC-104 §3). The model is asked for a day number and
 * {@code HH:mm}, but whatever it writes is read here: a few common Korean notations are turned into
 * a day and a time, and anything else, a day outside the period, or an end not after the start
 * becomes a problem on the row. A row with a problem cannot be added until the operator fixes it.
 */
public final class PasteRows {

  static final int TITLE_MAX = 100;
  static final int PLACE_MAX = 100;

  static final Set<String> CATEGORIES =
      Set.of("WORSHIP", "MEAL", "PROGRAM", "GROUP", "FREE", "MOVE", "OTHER");

  /**
   * What the screen gets for one row. {@code original} is what the model wrote for the three.
   * {@code koreaTime}: the model wrote the times in Korea time (#1411); only for an event abroad.
   */
  public record Draft(
      Integer day,
      String startTime,
      String endTime,
      String title,
      String place,
      String category,
      List<String> problems,
      Original original,
      boolean koreaTime) {}

  public record Original(String day, String startTime, String endTime) {}

  private static final Pattern NUMBER =
      Pattern.compile("(?:day|DAY|Day)?\\s*([0-9]{1,3})\\s*(?:일\\s*차|일\\s*째\\s*날?|째\\s*날?|차)?");
  private static final Pattern ORDINAL = Pattern.compile("(첫|둘|셋|넷|다섯|여섯|일곱)\\s*(?:째|쨋)\\s*날?");
  private static final Pattern ISO = Pattern.compile("([0-9]{4})-([0-9]{1,2})-([0-9]{1,2}).*");
  private static final Pattern MONTH_DAY =
      Pattern.compile("([0-9]{1,2})\\s*(?:월|/|\\.)\\s*([0-9]{1,2})\\s*일?.*");
  private static final Pattern WEEKDAY = Pattern.compile("\\(?\\s*([월화수목금토일])\\s*(?:요일)?\\s*\\)?");
  private static final Map<String, Integer> ORDINALS =
      Map.of("첫", 1, "둘", 2, "셋", 3, "넷", 4, "다섯", 5, "여섯", 6, "일곱", 7);
  private static final Map<String, DayOfWeek> WEEKDAYS =
      Map.of(
          "월", DayOfWeek.MONDAY,
          "화", DayOfWeek.TUESDAY,
          "수", DayOfWeek.WEDNESDAY,
          "목", DayOfWeek.THURSDAY,
          "금", DayOfWeek.FRIDAY,
          "토", DayOfWeek.SATURDAY,
          "일", DayOfWeek.SUNDAY);

  private static final Pattern CLOCK = Pattern.compile("([0-9]{1,2})\\s*[:：.]\\s*([0-9]{2})");
  private static final Pattern HANGUL_CLOCK =
      Pattern.compile("([0-9]{1,2})\\s*시\\s*(?:(반)|([0-9]{1,2})\\s*분)?");
  private static final Pattern MERIDIEM = Pattern.compile("^(오전|오후|아침|낮|저녁|밤|새벽|AM|PM|am|pm)\\s*");

  private PasteRows() {}

  /** Day {@code day} is the first day of an event that starts on {@code start}. */
  static Draft check(PasteModel.Row row, LocalDate start, int dayCount) {
    return check(row, EventDays.range(start, start.plusDays(dayCount - 1L)));
  }

  /** Day {@code n} is the {@code n}th event day: on days apart, the {@code n}th date (#1324). */
  static Draft check(PasteModel.Row row, EventDays period) {
    int dayCount = period.count();
    List<String> problems = new ArrayList<>();
    String rawDay = clean(row.day());
    String rawStart = clean(row.startTime());
    String rawEnd = clean(row.endTime());

    Integer day = day(rawDay, period);
    if (day == null) {
      problems.add("DAY_UNKNOWN");
    } else if (day < 1 || day > dayCount) {
      problems.add("DAY_OUT_OF_PERIOD");
    }
    String startTime = time(rawStart);
    if (startTime == null) {
      problems.add("START_UNKNOWN");
    }
    String endTime = null;
    if (!rawEnd.isEmpty()) {
      endTime = time(rawEnd);
      if (endTime == null) {
        problems.add("END_UNKNOWN");
      } else if (startTime != null && endTime.compareTo(startTime) <= 0) {
        problems.add("END_NOT_AFTER_START");
      }
    }
    String title = clean(row.title());
    if (title.isEmpty()) {
      problems.add("TITLE_REQUIRED");
    } else if (title.codePointCount(0, title.length()) > TITLE_MAX) {
      problems.add("TITLE_TOO_LONG");
    }
    String place = clean(row.place());
    if (place.codePointCount(0, place.length()) > PLACE_MAX) {
      problems.add("PLACE_TOO_LONG");
    }
    return new Draft(
        day != null && day >= 1 && day <= dayCount ? day : null,
        startTime,
        endTime,
        title,
        place.isEmpty() ? null : place,
        category(row.category()),
        List.copyOf(problems),
        new Original(rawDay, rawStart, rawEnd),
        Boolean.TRUE.equals(row.koreaTime()));
  }

  /**
   * The day number, or null when it cannot be read. "2", "2일차", "Day 2", "둘째 날", "2027-02-27",
   * "2/27 (토)", "2월 27일", "토요일" (when that weekday is once in the period). A date before the start
   * gives 0 or less and a date after the end more than {@code dayCount}: out of the period.
   */
  static Integer day(String text, LocalDate start, int dayCount) {
    return day(text, EventDays.range(start, start.plusDays(dayCount - 1L)));
  }

  /** {@link #day(String, LocalDate, int)} on the event's days; a date in a gap gives 0 (#1324). */
  static Integer day(String text, EventDays period) {
    LocalDate start = period.start();
    int dayCount = period.count();
    if (text.isEmpty()) {
      return null;
    }
    Matcher m = ISO.matcher(text);
    if (m.matches()) {
      return fromDate(period, Integer.parseInt(m.group(1)), m.group(2), m.group(3));
    }
    m = MONTH_DAY.matcher(text);
    if (m.matches()) {
      // The period's year; a month before the start month is the next year (a late-December
      // event running into January).
      int month = Integer.parseInt(m.group(1));
      int year = month < start.getMonthValue() ? start.getYear() + 1 : start.getYear();
      return fromDate(period, year, m.group(1), m.group(2));
    }
    m = NUMBER.matcher(text);
    if (m.matches()) {
      return Integer.parseInt(m.group(1));
    }
    m = ORDINAL.matcher(text);
    if (m.matches()) {
      return ORDINALS.get(m.group(1));
    }
    m = WEEKDAY.matcher(text);
    if (m.matches()) {
      DayOfWeek wanted = WEEKDAYS.get(m.group(1));
      Integer found = null;
      for (int day = 1; day <= dayCount; day++) {
        if (period.date(day).getDayOfWeek() == wanted) {
          if (found != null) {
            return null; // the same weekday twice in the period
          }
          found = day;
        }
      }
      return found;
    }
    return null;
  }

  private static Integer fromDate(EventDays period, int year, String month, String dayOfMonth) {
    try {
      LocalDate date = LocalDate.of(year, Integer.parseInt(month), Integer.parseInt(dayOfMonth));
      long day = ChronoUnit.DAYS.between(period.start(), date) + 1;
      if (period.apart() && !date.isBefore(period.start())) {
        day =
            date.isAfter(period.end())
                ? period.count() + ChronoUnit.DAYS.between(period.end(), date)
                : period.dayOf(date);
      }
      return (int) Math.max(Math.min(day, 10_000), -10_000);
    } catch (DateTimeException e) {
      return null;
    }
  }

  /**
   * {@code HH:mm}, or null when it cannot be read or is not a time of day. "9:00", "09:00", "9.30",
   * "9시", "9시 30분", "9시반", "오후 2시", "저녁 7:30". "24:00" and "25:00" are not times.
   */
  public static String time(String text) {
    if (text.isEmpty()) {
      return null;
    }
    String rest = text;
    String meridiem = null;
    Matcher prefix = MERIDIEM.matcher(rest);
    if (prefix.find()) {
      meridiem = prefix.group(1);
      rest = rest.substring(prefix.end());
    }
    int hour;
    int minute;
    Matcher m = CLOCK.matcher(rest);
    if (m.matches()) {
      hour = Integer.parseInt(m.group(1));
      minute = Integer.parseInt(m.group(2));
    } else {
      m = HANGUL_CLOCK.matcher(rest);
      if (!m.matches()) {
        return null;
      }
      hour = Integer.parseInt(m.group(1));
      minute = m.group(2) != null ? 30 : m.group(3) != null ? Integer.parseInt(m.group(3)) : 0;
    }
    if (meridiem != null) {
      if (hour < 1 || hour > 12) {
        return null;
      }
      boolean afternoon =
          switch (meridiem) {
            case "오후", "저녁", "밤", "PM", "pm" -> true;
            case "낮" -> hour < 6; // 낮 1시 = 13:00, 낮 12시 = 12:00
            default -> false;
          };
      if ("밤".equals(meridiem) && hour == 12) {
        hour = 0; // 밤 12시
      } else if (afternoon && hour < 12) {
        hour += 12;
      } else if (!afternoon && hour == 12 && !"낮".equals(meridiem)) {
        hour = 0; // 오전·새벽 12시
      }
    }
    if (hour > 23 || minute > 59) {
      return null;
    }
    return String.format(Locale.ROOT, "%02d:%02d", hour, minute);
  }

  /** A kind of item the timetable has; anything else is {@code OTHER}. */
  public static String category(String raw) {
    String category = clean(raw).toUpperCase(Locale.ROOT);
    return CATEGORIES.contains(category) ? category : "OTHER";
  }

  private static String clean(String value) {
    return value == null ? "" : value.strip();
  }
}
