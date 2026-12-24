package app.scene.event.task.suggest;

import java.util.EnumMap;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Shortens a long retrospective for the model (#1359). The "잘된 점 / 아쉬운 점 / 다음에는" shape ends with
 * the part the next event needs most, so a plain cut from the front would lose exactly that. Here
 * "다음에는" and "아쉬운 점" are kept first, each sure of half the room, and what is left goes to the rest.
 * A text without those headings keeps its beginning.
 */
public final class RetrospectiveCut {

  private enum Part {
    REST,
    TO_IMPROVE,
    NEXT_TIME
  }

  /**
   * A line that is only the heading, with an optional "#", number or bullet before and ":" after.
   */
  private static final Pattern HEADING =
      Pattern.compile(
          "(?m)^[ \\t#*\\-0-9.)]*(?:(?<rest>잘된 점|잘한 점|좋았던 점)|(?<improve>아쉬운 점|아쉬웠던 점)"
              + "|(?<next>다음에는|다음에|다음에 바꿀 점))[ \\t*:：]*$");

  private RetrospectiveCut() {}

  public static String cut(String text, int max) {
    if (text.length() <= max) {
      return text;
    }
    Map<Part, String> parts = parts(text);
    String next = parts.getOrDefault(Part.NEXT_TIME, "");
    String improve = parts.getOrDefault(Part.TO_IMPROVE, "");
    if (next.isEmpty() && improve.isEmpty()) {
      return head(text, max);
    }
    // Two blank-line joints at most between the three parts.
    int room = max - 4;
    String keptNext = head(next, Math.max(room / 2, room - improve.length()));
    String keptImprove = head(improve, room - keptNext.length());
    String keptRest =
        head(parts.getOrDefault(Part.REST, ""), room - keptNext.length() - keptImprove.length());
    StringBuilder out = new StringBuilder();
    for (String part : new String[] {keptRest, keptImprove, keptNext}) {
      if (!part.isEmpty()) {
        out.append(out.isEmpty() ? "" : "\n\n").append(part);
      }
    }
    return out.toString();
  }

  private static Map<Part, String> parts(String text) {
    Map<Part, String> parts = new EnumMap<>(Part.class);
    Matcher heading = HEADING.matcher(text);
    Part current = Part.REST;
    int from = 0;
    while (heading.find()) {
      add(parts, current, text.substring(from, heading.start()));
      from = heading.start();
      current =
          heading.group("next") != null
              ? Part.NEXT_TIME
              : heading.group("improve") != null ? Part.TO_IMPROVE : Part.REST;
    }
    add(parts, current, text.substring(from));
    return parts;
  }

  private static void add(Map<Part, String> parts, Part part, String text) {
    String clean = text.strip();
    if (!clean.isEmpty()) {
      parts.merge(part, clean, (a, b) -> a + "\n\n" + b);
    }
  }

  private static String head(String text, int max) {
    return text.length() <= max ? text : text.substring(0, Math.max(0, max)).strip();
  }
}
