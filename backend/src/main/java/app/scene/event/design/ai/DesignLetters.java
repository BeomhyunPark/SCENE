package app.scene.event.design.ai;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.JsonNodeFactory;
import tools.jackson.databind.node.ObjectNode;

/**
 * Where a design's words stand, checked (api.md "AI 디자인"). The model's answer becomes a new node
 * with the known keys only and every number inside its range; the title's lines together always say
 * the title, whatever the model wrote. How wide the letters turn out and whether they read on the
 * picture is for the screen to measure, with the real fonts.
 *
 * <p>Each shape's short side is 1000: the poster 1000 x 1414, the card 2000 x 1000, the name tag's
 * top 1590 x 1000 and the banner 5556 x 1000.
 */
final class DesignLetters {

  static final Set<String> FONTS =
      Set.of("brush", "pen", "song", "batang", "hahm", "gothic", "block", "round", "jua", "poster");
  static final Set<String> SLOTS =
      Set.of("title", "event", "dates", "days", "place", "church", "verse");
  static final int SLOTS_MAX = 14;
  private static final int TEXT_MAX = 300;

  private static final Pattern COLOR = Pattern.compile("#[0-9a-fA-F]{6}");

  private DesignLetters() {}

  /** {@code {font, palette, poster}}, or null when nothing in it can be used. */
  static ObjectNode poster(JsonNode out, String title) {
    if (out == null || !out.isObject()) {
      return null;
    }
    ObjectNode letters = JsonNodeFactory.instance.objectNode();
    letters.put("font", font(out.path("font"), "gothic"));
    JsonNode palette = out.path("palette");
    ObjectNode colors = letters.putObject("palette");
    colors.put("paper", color(palette.path("paper"), "#ffffff"));
    colors.put("ink", color(palette.path("ink"), "#111111"));
    colors.put("color", color(palette.path("color"), "#1f2a5a"));
    String onArt = color(palette.path("onArt"), "#ffffff");
    colors.put("onArt", onArt);
    ArrayNode slots = slots(out.path("poster"), title, 1000, 1414, onArt);
    if (slots.isEmpty()) {
      return null;
    }
    letters.set("poster", slots);
    return letters;
  }

  /**
   * {@code {card, tag, banner, bannerY}}, or null when a shape has no words. {@code bannerColor} is
   * there for drafts without a banner picture only: it goes on where their landscape ends.
   */
  static ObjectNode wide(JsonNode out, String title) {
    if (out == null || !out.isObject()) {
      return null;
    }
    ArrayNode card = slots(out.path("card"), title, 2000, 1000, "#ffffff");
    ArrayNode tag = slots(out.path("tag"), title, 1590, 1000, "#ffffff");
    ArrayNode banner = slots(out.path("banner"), title, 5556, 1000, "#ffffff");
    if (card.isEmpty() || tag.isEmpty() || banner.isEmpty()) {
      return null;
    }
    ObjectNode letters = JsonNodeFactory.instance.objectNode();
    letters.set("card", card);
    letters.set("tag", tag);
    letters.set("banner", banner);
    if (out.hasNonNull("bannerColor")) {
      letters.put("bannerColor", color(out.path("bannerColor"), "#1f2a5a"));
    }
    letters.put("bannerY", number(out.path("bannerY"), 0, 1, 0.5));
    return letters;
  }

  /**
   * {@code before} with the poster's words where the operator put them; the font and the palette
   * stay. {@code own} tells the screen to keep the colours as they are. Null when no title is left.
   */
  static ObjectNode posterByHand(JsonNode before, JsonNode given, String title) {
    ArrayNode slots = slots(given.path("poster"), title, 1000, 1414, "#ffffff");
    if (slots.isEmpty()) {
      return null;
    }
    ObjectNode letters = (ObjectNode) before.deepCopy();
    letters.set("poster", slots);
    letters.put("own", true);
    return letters;
  }

  /** The same for the card, the name tag and the banner, which come together. */
  static ObjectNode wideByHand(JsonNode before, JsonNode given, String title) {
    ObjectNode shapes = (ObjectNode) given.deepCopy();
    for (String own : List.of("bannerColor", "bannerY")) {
      shapes.remove(own);
      if (before.hasNonNull(own)) {
        shapes.set(own, before.get(own));
      }
    }
    ObjectNode letters = wide(shapes, title);
    return letters == null ? null : letters.put("own", true);
  }

  private static ArrayNode slots(
      JsonNode value, String title, double width, double height, String ink) {
    ArrayNode slots = JsonNodeFactory.instance.arrayNode();
    if (!value.isArray()) {
      return slots;
    }
    List<ObjectNode> titles = new ArrayList<>();
    for (JsonNode one : value) {
      String name = one.path("slot").isString() ? one.path("slot").asString() : "";
      if (!SLOTS.contains(name) || slots.size() >= SLOTS_MAX) {
        continue;
      }
      double size = number(one.path("size"), 18, 1400, 0);
      if (size <= 0) {
        continue;
      }
      ObjectNode slot = JsonNodeFactory.instance.objectNode();
      slot.put("slot", name);
      String text = one.path("text").asString("").strip();
      slot.put("text", "title".equals(name) ? text : brokenLines(text));
      slot.put("x", number(one.path("x"), 0, width, width / 2));
      slot.put("y", number(one.path("y"), 0, height, height / 2));
      slot.put("size", size);
      slot.put("font", font(one.path("font"), "gothic"));
      slot.put("weight", weight(one.path("weight")));
      slot.put("color", color(one.path("color"), ink));
      String align = one.path("align").asString("left");
      slot.put("align", Set.of("left", "center", "right").contains(align) ? align : "left");
      slot.put("tracking", number(one.path("tracking"), -0.1, 0.6, 0));
      slot.put("rotate", number(one.path("rotate"), -90, 90, 0));
      slot.put("vertical", one.path("vertical").asBoolean(false));
      slots.add(slot);
      if ("title".equals(name)) {
        titles.add(slot);
      }
    }
    sayTheTitle(slots, titles, title);
    return titles.isEmpty() ? JsonNodeFactory.instance.arrayNode() : slots;
  }

  /**
   * The app says every word but the title's, so only where its lines break is kept; the screen
   * ignores it once the event's own words have changed.
   */
  private static String brokenLines(String text) {
    return text.contains("\n") && text.length() <= TEXT_MAX ? text : "";
  }

  /** The lines must read as the title; when they do not, the title is split over them again. */
  private static void sayTheTitle(ArrayNode slots, List<ObjectNode> titles, String title) {
    StringBuilder said = new StringBuilder();
    titles.forEach(slot -> said.append(slot.get("text").asString()));
    if (titles.isEmpty() || bare(said.toString()).equals(bare(title))) {
      return;
    }
    List<String> lines = lines(title, titles.size());
    for (int i = 0; i < titles.size(); i++) {
      if (i < lines.size()) {
        titles.get(i).put("text", lines.get(i));
      } else {
        ObjectNode extra = titles.get(i);
        slots.removeIf(slot -> slot == extra);
      }
    }
  }

  /** The words over at most {@code count} lines, about as long as each other. */
  static List<String> lines(String title, int count) {
    String[] words = title.strip().split("\\s+");
    int rows = Math.min(count, words.length);
    List<String> lines = new ArrayList<>();
    int at = 0;
    for (int row = 0; row < rows; row++) {
      int take = (words.length - at + rows - row - 1) / (rows - row);
      lines.add(String.join(" ", List.of(words).subList(at, at + take)));
      at += take;
    }
    return lines;
  }

  private static String bare(String text) {
    return text.replaceAll("\\s+", "");
  }

  private static String font(JsonNode value, String other) {
    return value.isString() && FONTS.contains(value.asString()) ? value.asString() : other;
  }

  private static String color(JsonNode value, String other) {
    return value.isString() && COLOR.matcher(value.asString()).matches() ? value.asString() : other;
  }

  private static int weight(JsonNode value) {
    int weight = value.isNumber() ? value.asInt() : 700;
    return weight < 550 ? 400 : weight < 800 ? 700 : 900;
  }

  private static double number(JsonNode value, double min, double max, double other) {
    if (!value.isNumber() || !Double.isFinite(value.asDouble())) {
      return other;
    }
    double number = Math.min(max, Math.max(min, value.asDouble()));
    return Math.round(number * 1000) / 1000.0;
  }
}
