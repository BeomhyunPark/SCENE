package app.scene.event.ask;

import app.scene.event.lifecycle.EventWords;
import java.time.LocalDate;
import java.util.List;

/** Dates, counts and joined names the way the screens write them. */
final class AskWords {

  private static final String WEEKDAYS = "월화수목금토일";

  /** More names than this in one sentence are counted instead. */
  private static final int NAMES_MAX = 3;

  private AskWords() {}

  /** {@code 1월 22일 (금)}. */
  static String date(LocalDate date) {
    return day(date) + " (" + WEEKDAYS.charAt(date.getDayOfWeek().getValue() - 1) + ")";
  }

  /** {@code 1월 22일}. */
  static String day(LocalDate date) {
    return date.getMonthValue() + "월 " + date.getDayOfMonth() + "일";
  }

  /** {@code 어제}, {@code 오늘}, {@code 내일}, else {@code 1월 22일}. */
  static String near(LocalDate date, LocalDate today) {
    if (date.equals(today)) {
      return "오늘";
    }
    if (date.equals(today.plusDays(1))) {
      return "내일";
    }
    return date.equals(today.minusDays(1)) ? "어제" : day(date);
  }

  static String topic(String word) {
    return EventWords.josa(word, "은");
  }

  static String subject(String word) {
    return EventWords.josa(word, "이");
  }

  static String object(String word) {
    return EventWords.josa(word, "을");
  }

  static String quoted(String word, String particle) {
    return "‘" + word + "’" + EventWords.josa(word, particle).substring(word.length());
  }

  /** {@code 1조, 2조}; more than three are {@code 1조, 2조 등 5곳}. */
  static String names(List<String> names) {
    return names.size() <= NAMES_MAX
        ? String.join(", ", names)
        : String.join(", ", names.subList(0, 2)) + " 등 " + names.size() + "곳";
  }

  static String won(long amount) {
    return String.format("%,d원", amount);
  }

  static String clip(String text, int max) {
    String line = text == null ? "" : text.replaceAll("\\s+", " ").strip();
    return line.codePointCount(0, line.length()) <= max
        ? line
        : line.substring(0, line.offsetByCodePoints(0, max)) + "…";
  }
}
