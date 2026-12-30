package app.scene.event.oneline;

import java.util.List;
import java.util.Locale;
import java.util.function.Function;
import java.util.regex.Pattern;

/** Matches a vehicle, room or group name as an operator writes it to the ones the event has. */
public final class WrittenNames {

  private WrittenNames() {}

  /** The rows with exactly the written name, or else the ones it is part of. */
  public static <T> List<T> match(String written, List<T> rows, Function<T, String> name) {
    List<T> exact =
        rows.stream().filter(row -> compact(name.apply(row)).equals(compact(written))).toList();
    return exact.isEmpty()
        ? rows.stream().filter(row -> matches(written, name.apply(row))).toList()
        : exact;
  }

  /** "205호" is part of "은혜관 205호", but "3호차" is not part of "13호차". */
  public static boolean matches(String written, String name) {
    String word = compact(written);
    if (word.isEmpty()) {
      return false;
    }
    String before = Character.isDigit(word.charAt(0)) ? "(?<![0-9])" : "";
    String after = Character.isDigit(word.charAt(word.length() - 1)) ? "(?![0-9])" : "";
    return Pattern.compile(before + Pattern.quote(word) + after).matcher(compact(name)).find();
  }

  private static String compact(String text) {
    return text == null ? "" : text.replaceAll("\\s+", "").toLowerCase(Locale.ROOT);
  }
}
