package app.scene.event.design.ai;

import app.scene.event.lifecycle.EventDays;
import app.scene.event.lifecycle.EventProfile;
import java.time.LocalDate;
import java.time.format.TextStyle;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * The event's own words on a design, always as the app has them now: {@code 2.25 – 27}, {@code 목 –
 * 토}, the place, the church. The screen lays exactly these, so a day changed later changes every
 * piece drawn after.
 */
public record DesignFacts(String event, String dates, String days, String place, String church) {

  private static final String CITY = "서울|부산|대구|인천|광주|대전|울산|세종";
  private static final String PROVINCE = "경기|강원|제주|충청?[북남]|전라?[북남]|경상?[북남]";

  /** "경기도 가평군 설악면 유명산길 61-43 푸른숲수련원": a region, a street or a lot with its number, a name. */
  private static final Pattern ADDRESS =
      Pattern.compile(
          ("(?=(?:(?:CITY|PROVINCE)[가-힣]*|[가-힣]{1,4}[시군구])\\s)"
                  + "(?:(?<city>CITY)(?:특별시|광역시|특별자치시|시)?\\s+"
                  + "|(?:PROVINCE)(?:특별자치)?도?\\s+)?"
                  + "(?:(?<town>[가-힣]{2,4})[시군]\\s+)?(?:[가-힣]{1,4}구\\s+)?"
                  + "(?:(?:AREA)*[가-힣0-9]+(?:로|길)\\s*|(?:AREA)+)"
                  + "\\d+(?:-\\d+)?(?:번길\\s*\\d+(?:-\\d+)?|번지)?,?\\s+"
                  + "(?:\\([^)]*\\)\\s*)?(?<venue>[^\\d\\s(].+)")
              .replace("CITY", CITY)
              .replace("PROVINCE", PROVINCE)
              .replace("AREA", "[가-힣0-9]+[읍면동리가]\\s+"));

  static DesignFacts of(EventProfile event) {
    String place = place(event.name(), event.place());
    return new DesignFacts(
        event.name().strip(),
        dates(event.days()),
        weekdays(event.days()),
        place,
        church(event.name() + place, event.spaceName()));
  }

  /**
   * A place the name already says ("캄보디아 비전트립", 캄보디아) is not written again, and a street address in
   * front of the venue is shortened to its town, as posters do.
   */
  static String place(String name, String place) {
    if (place == null || squeezed(name).contains(squeezed(place))) {
      return "";
    }
    Matcher address = ADDRESS.matcher(place.strip());
    if (!address.matches()) {
      return place.strip();
    }
    String town = address.group("city") != null ? address.group("city") : address.group("town");
    String venue = address.group("venue");
    return town == null || venue.contains(town) ? venue : town + " " + venue;
  }

  /** A church the name or the place already says ("한빛교회 본당", 한빛교회) is not written again. */
  static String church(String said, String church) {
    return church == null || squeezed(said).contains(squeezed(church)) ? "" : church.strip();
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
