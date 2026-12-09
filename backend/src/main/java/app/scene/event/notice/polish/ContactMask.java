package app.scene.event.notice.polish;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Phone numbers and email addresses stay on the server (DEC-099 §2): before the call they become
 * {@code [연락처1]}, {@code [연락처2]} …, and the reply gets them back. The same value gets the same
 * placeholder. Public so other AI features (DEC-101 retrospective draft) mask what they send the
 * same way.
 */
public final class ContactMask {

  private static final Pattern CONTACT =
      Pattern.compile(
          "[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\\.[A-Za-z0-9-]+)+"
              + "|(?<![0-9])(?:\\+82[- .]?)?0?1[016789][- .]?[0-9]{3,4}[- .]?[0-9]{4}(?![0-9])"
              + "|(?<![0-9])0[2-6][0-9]?[- .)]?[0-9]{3,4}[- .]?[0-9]{4}(?![0-9])"
              + "|(?<![0-9])1[5-9][0-9]{2}[- .]?[0-9]{4}(?![0-9])");
  private static final Pattern PLACEHOLDER = Pattern.compile("\\[연락처([0-9]+)\\]");

  private final Map<String, String> byValue = new LinkedHashMap<>();
  private final Map<String, String> byToken = new LinkedHashMap<>();

  public String mask(String text) {
    Matcher matcher = CONTACT.matcher(text);
    StringBuilder out = new StringBuilder();
    while (matcher.find()) {
      String value = matcher.group();
      String token =
          byValue.computeIfAbsent(
              value,
              v -> {
                String t = "[연락처" + (byValue.size() + 1) + "]";
                byToken.put(t, v);
                return t;
              });
      matcher.appendReplacement(out, Matcher.quoteReplacement(token));
    }
    matcher.appendTail(out);
    return out.toString();
  }

  /** Puts the values back. A placeholder this mask did not make stays as written. */
  public String unmask(String text) {
    Matcher matcher = PLACEHOLDER.matcher(text);
    StringBuilder out = new StringBuilder();
    while (matcher.find()) {
      String value = byToken.getOrDefault(matcher.group(), matcher.group());
      matcher.appendReplacement(out, Matcher.quoteReplacement(value));
    }
    matcher.appendTail(out);
    return out.toString();
  }

  /**
   * Takes out every phone number and email address, for text the model read where nothing was
   * masked first (일정표 사진, DEC-104 Follow-up 2026-12-09). Placeholders this mask made are left
   * alone, so {@link #unmask} can still put the pasted text's values back afterwards.
   */
  public static String strip(String text) {
    return CONTACT.matcher(text).replaceAll("").replaceAll("[ \t]{2,}", " ").strip();
  }

  /** Whether every placeholder this mask made is in {@code text} (a dropped phone is a failure). */
  public boolean keepsAll(String text) {
    return byToken.keySet().stream().allMatch(text::contains);
  }

  int size() {
    return byToken.size();
  }
}
