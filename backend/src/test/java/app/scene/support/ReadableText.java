package app.scene.support;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;
import tools.jackson.databind.JsonNode;

/**
 * The human-readable text of a JSON response: every string value except ids and timestamps.
 *
 * <p>Privacy checks for a short piece of a value (such as the last four digits of a phone number)
 * run on this text, so a random UUID, sequence number or {@code createdAt} that happens to hold the
 * same digits cannot fail the test. Checks for a full value still belong on the whole JSON.
 */
public final class ReadableText {

  private static final Pattern UUID =
      Pattern.compile(
          "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}");
  private static final Pattern TIMESTAMP =
      Pattern.compile(
          "\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}(:\\d{2}(\\.\\d+)?)?(Z|[+-]\\d{2}:\\d{2})?");

  private ReadableText() {}

  public static String of(JsonNode node) {
    List<String> out = new ArrayList<>();
    collect(node, out);
    return String.join("\n", out);
  }

  private static void collect(JsonNode node, List<String> out) {
    if (node.isString()) {
      String value = node.asString();
      if (!UUID.matcher(value).matches() && !TIMESTAMP.matcher(value).matches()) {
        out.add(value);
      }
      return;
    }
    for (JsonNode child : node) {
      collect(child, out);
    }
  }
}
