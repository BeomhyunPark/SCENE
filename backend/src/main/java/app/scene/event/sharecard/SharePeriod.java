package app.scene.event.sharecard;

import app.scene.event.lifecycle.EventDays;
import java.time.LocalDate;
import java.time.format.TextStyle;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * The event's days as the apply page writes them ({@code eventPeriod.ts}): {@code 2월 25일 (목) – 27일
 * (토)}, one day, or days apart {@code 1월 9일 (토) – 10일 (일), 17일 (일)} (#1324).
 */
final class SharePeriod {

  private SharePeriod() {}

  /** Null without a start date. */
  static String text(EventDays days) {
    if (days.isEmpty()) {
      return null;
    }
    List<String> runs = new ArrayList<>();
    LocalDate written = null;
    for (LocalDate[] run : runs(days)) {
      String text = word(run[0], written);
      if (!run[1].equals(run[0])) {
        text += " – " + word(run[1], run[0]);
      }
      runs.add(text);
      written = run[1];
    }
    return String.join(", ", runs);
  }

  /** First and last day of each stretch of days in a row. */
  private static List<LocalDate[]> runs(EventDays days) {
    List<LocalDate[]> runs = new ArrayList<>();
    if (!days.apart()) {
      runs.add(new LocalDate[] {days.start(), days.end()});
      return runs;
    }
    for (LocalDate day : days.apartDates()) {
      LocalDate[] last = runs.isEmpty() ? null : runs.getLast();
      if (last != null && ChronoUnit.DAYS.between(last[1], day) == 1) {
        last[1] = day;
      } else {
        runs.add(new LocalDate[] {day, day});
      }
    }
    return runs;
  }

  /** The month only where it changes from the date written before. */
  private static String word(LocalDate day, LocalDate before) {
    boolean sameMonth =
        before != null
            && before.getYear() == day.getYear()
            && before.getMonthValue() == day.getMonthValue();
    return (sameMonth ? "" : day.getMonthValue() + "월 ")
        + day.getDayOfMonth()
        + "일 ("
        + day.getDayOfWeek().getDisplayName(TextStyle.SHORT, Locale.KOREAN)
        + ")";
  }
}
