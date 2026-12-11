package app.scene.support;

import java.util.regex.Pattern;
import tools.jackson.databind.JsonNode;

/**
 * Text for a leak check ("this response carries no phone digits"). A body also holds ids,
 * timestamps and tokens the test did not choose, and a short digit string such as a phone tail can
 * sit inside one by chance: {@code 8765} in {@code …32.687656Z}, {@code 010-} at a UUID group
 * boundary. {@link #of} takes those out, so {@code doesNotContain} reads only what the application
 * put there on purpose.
 */
public final class StableText {

  private static final String HEX = "[0-9a-fA-F]";
  private static final Pattern UUID =
      Pattern.compile(HEX + "{8}-" + HEX + "{4}-" + HEX + "{4}-" + HEX + "{4}-" + HEX + "{12}");

  /** ISO and PostgreSQL date-times, with or without seconds, fraction and offset. */
  private static final Pattern TIMESTAMP =
      Pattern.compile(
          "\\d{4}-\\d{2}-\\d{2}[T ]\\d{2}:\\d{2}(:\\d{2}(\\.\\d+)?)?(Z|[+-]\\d{2}(:?\\d{2})?)?");

  /** Random tokens and digests in hex, 16 bytes and up. */
  private static final Pattern HEX_TOKEN =
      Pattern.compile("(?<!" + HEX + ")" + HEX + "{32,}(?!" + HEX + ")");

  private StableText() {}

  public static String of(String text) {
    String out = UUID.matcher(text).replaceAll("<id>");
    out = TIMESTAMP.matcher(out).replaceAll("<time>");
    return HEX_TOKEN.matcher(out).replaceAll("<token>");
  }

  public static String of(JsonNode node) {
    return of(node.toString());
  }
}
