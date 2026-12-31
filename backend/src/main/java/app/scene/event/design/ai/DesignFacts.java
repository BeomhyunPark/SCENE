package app.scene.event.design.ai;

import app.scene.event.lifecycle.EventDays;
import app.scene.event.lifecycle.EventProfile;
import java.time.LocalDate;
import java.time.format.TextStyle;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.stream.Collectors;

/**
 * The event's own words on a design, always as the app has them now: {@code 2.25 – 27}, {@code 목 –
 * 토}, the place, the church. The screen lays exactly these, so a day changed later changes every
 * piece drawn after.
 */
public record DesignFacts(String event, String dates, String days, String place, String church) {

  static DesignFacts of(EventProfile event) {
    return new DesignFacts(
        event.name().strip(),
        dates(event.days()),
        weekdays(event.days()),
        place(event.name(), event.place()),
        event.spaceName() == null ? "" : event.spaceName().strip());
  }

  /** A place the name already says ("캄보디아 비전트립", 캄보디아) is not written again. */
  static String place(String name, String place) {
    if (place == null || squeezed(name).contains(squeezed(place))) {
      return "";
    }
    return place.strip();
  }

  private static String squeezed(String words) {
    return words.replaceAll("\\s+", "");
  }

  static String dates(EventDays days) {
    if (days.isEmpty()) {
      return "";
    }
    if (days.apart() && days.apartDates().size() <= 4) {
      List<String> words = new ArrayList<>();
      LocalDate before = null;
      for (LocalDate day : days.apartDates()) {
        words.add(word(day, before));
        before = day;
      }
      return String.join(", ", words);
    }
    String first = word(days.start(), null);
    return days.end().equals(days.start()) ? first : first + " – " + word(days.end(), days.start());
  }

  static String weekdays(EventDays days) {
    if (days.isEmpty()) {
      return "";
    }
    if (days.apart()) {
      return days.apartDates().stream()
          .map(DesignFacts::weekday)
          .distinct()
          .collect(Collectors.joining(", "));
    }
    String first = weekday(days.start());
    return days.end().equals(days.start()) ? first : first + " – " + weekday(days.end());
  }

  private static String word(LocalDate day, LocalDate before) {
    boolean sameMonth =
        before != null
            && before.getYear() == day.getYear()
            && before.getMonthValue() == day.getMonthValue();
    return (sameMonth ? "" : day.getMonthValue() + ".") + day.getDayOfMonth();
  }

  private static String weekday(LocalDate day) {
    return day.getDayOfWeek().getDisplayName(TextStyle.SHORT, Locale.KOREAN);
  }
}
