package app.scene.event.nametag;

import java.util.Arrays;
import java.util.Base64;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.JsonNodeFactory;
import tools.jackson.databind.node.ObjectNode;

/**
 * The name-tag template shape (명찰 편집기 #990, DEC-119 Follow-up, api.md "명찰 템플릿"). Both the
 * operator's save and every AI draft pass {@link #check}: the answer is a new node holding only the
 * known keys, with every number and word inside its range. Anything else is {@link Invalid} with a
 * path such as {@code front.elements[2].x}. Positions are millimetres from the card's top left
 * corner and an element must lie inside the card. Text may hold only the known variables ({@link
 * #VARIABLES}); an unknown {@code {…}} is refused.
 */
public final class NameTagTemplateSchema {

  public static final int SCHEMA = 1;
  public static final double CARD_MIN_MM = 30;
  public static final double CARD_MAX_MM = 200;
  public static final int ELEMENTS_MAX = 60;
  public static final int TEXT_MAX = 300;
  public static final int IMAGES_MAX = 8;
  public static final int IMAGE_BYTES_MAX = 1_500_000;

  /** Slack for rounding on the card edge (mm). */
  static final double EDGE = 0.5;

  /** The variables a text may hold (DEC-119 Follow-up §3). */
  public static final List<String> VARIABLES =
      List.of("이름", "조", "역할", "조 역할", "또래", "행사 이름", "조직 이름");

  public static final Set<String> FONTS = Set.of("gothic", "myeongjo", "display");
  static final Set<Integer> WEIGHTS = Set.of(400, 700, 900);
  static final Set<String> ALIGNS = Set.of("left", "center", "right");
  static final Set<String> IMAGE_ROLES = Set.of("background", "logo", "image");
  static final Set<String> IMAGE_FITS = Set.of("cover", "contain");
  static final Set<String> ARTS = Set.of("sunrise", "night", "leaf", "rainbow", "ridge");
  static final Set<String> TYPES = Set.of("text", "image", "line", "rect", "timetable");

  private static final Pattern COLOR = Pattern.compile("#[0-9a-fA-F]{6}");
  private static final Pattern ID = Pattern.compile("[A-Za-z0-9_-]{1,40}");
  private static final Pattern VARIABLE = Pattern.compile("\\{([^{}]*)\\}");
  private static final Pattern DATA_URL =
      Pattern.compile("data:(image/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)");

  /** A value outside the shape. {@link #getMessage()} is the path, never the value. */
  public static final class Invalid extends RuntimeException {
    private static final long serialVersionUID = 1L;

    public Invalid(String path) {
      super(path, null, false, false);
    }

    public String path() {
      return getMessage();
    }
  }

  /**
   * What a design may be: the variables its texts hold, the longest side of its card and the
   * element types it has besides the name tag's.
   */
  public record Shape(List<String> variables, double cardMaxMm, Set<String> moreTypes) {}

  private static final Shape NAME_TAG = new Shape(VARIABLES, CARD_MAX_MM, Set.of());

  private NameTagTemplateSchema() {}

  /** The checked template, or {@link Invalid}. */
  public static ObjectNode check(JsonNode template) {
    return check(template, NAME_TAG);
  }

  /** The same shape for another design whose texts hold {@code variables} (큰 화면, DEC-186). */
  public static ObjectNode check(JsonNode template, List<String> variables) {
    return check(template, new Shape(variables, CARD_MAX_MM, Set.of()));
  }

  /** The same shape for another design (안내 표지, DEC-187). */
  public static ObjectNode check(JsonNode template, Shape shape) {
    ObjectNode root = object(template, "template");
    only(root, "template", "schema", "card", "front", "back");
    if (integer(root.get("schema"), "schema", SCHEMA, SCHEMA) != SCHEMA) {
      throw new Invalid("schema");
    }
    ObjectNode card = object(root.get("card"), "card");
    only(card, "card", "widthMm", "heightMm");
    double width = number(card.get("widthMm"), "card.widthMm", CARD_MIN_MM, shape.cardMaxMm());
    double height = number(card.get("heightMm"), "card.heightMm", CARD_MIN_MM, shape.cardMaxMm());
    ObjectNode out = JsonNodeFactory.instance.objectNode();
    out.put("schema", SCHEMA);
    ObjectNode outCard = out.putObject("card");
    outCard.put("widthMm", round(width));
    outCard.put("heightMm", round(height));
    int[] images = {0};
    for (String side : List.of("front", "back")) {
      out.set(side, side(root.get(side), side, width, height, images, shape, false, new int[1]));
    }
    return out;
  }

  /**
   * One side. With {@code lenient}, an element outside the shape is dropped instead of refusing the
   * side (AI drafts, DEC-119 Follow-up §6); {@code dropped[0]} counts them.
   */
  public static ObjectNode side(
      JsonNode value,
      String path,
      double width,
      double height,
      int[] images,
      boolean lenient,
      int[] dropped) {
    return side(value, path, width, height, images, NAME_TAG, lenient, dropped);
  }

  private static ObjectNode side(
      JsonNode value,
      String path,
      double width,
      double height,
      int[] images,
      Shape shape,
      boolean lenient,
      int[] dropped) {
    ObjectNode side = object(value, path);
    only(side, path, "background", "elements");
    ObjectNode out = JsonNodeFactory.instance.objectNode();
    out.put("background", color(side.get("background"), path + ".background"));
    JsonNode elements = side.get("elements");
    if (elements == null || !elements.isArray() || elements.size() > ELEMENTS_MAX) {
      throw new Invalid(path + ".elements");
    }
    ArrayNode list = out.putArray("elements");
    Set<String> ids = new HashSet<>();
    for (int i = 0; i < elements.size(); i++) {
      String at = path + ".elements[" + i + "]";
      try {
        ObjectNode element = element(elements.get(i), at, width, height, images, shape);
        if (!ids.add(element.get("id").asString())) {
          throw new Invalid(at + ".id");
        }
        list.add(element);
      } catch (Invalid e) {
        if (!lenient) {
          throw e;
        }
        dropped[0]++;
      }
    }
    return out;
  }

  private static ObjectNode element(
      JsonNode value, String path, double width, double height, int[] images, Shape shape) {
    ObjectNode element = object(value, path);
    String type = text(element.get("type"), path + ".type", 20);
    if (!TYPES.contains(type) && !shape.moreTypes().contains(type)) {
      throw new Invalid(path + ".type");
    }
    Set<String> keys = new HashSet<>(List.of("id", "type", "x", "y", "w", "h"));
    ObjectNode out = JsonNodeFactory.instance.objectNode();
    String id = text(element.get("id"), path + ".id", 40);
    if (!ID.matcher(id).matches()) {
      throw new Invalid(path + ".id");
    }
    out.put("id", id);
    out.put("type", type);
    double x = number(element.get("x"), path + ".x", 0, width);
    double y = number(element.get("y"), path + ".y", 0, height);
    double w = number(element.get("w"), path + ".w", 0.5, width);
    double h = number(element.get("h"), path + ".h", 0.1, height);
    if (x + w > width + EDGE) {
      throw new Invalid(path + ".w");
    }
    if (y + h > height + EDGE) {
      throw new Invalid(path + ".h");
    }
    out.put("x", round(x));
    out.put("y", round(y));
    out.put("w", round(w));
    out.put("h", round(h));
    switch (type) {
      case "text" -> {
        keys.addAll(
            List.of(
                "text",
                "font",
                "size",
                "weight",
                "color",
                "letterSpacing",
                "lineHeight",
                "align",
                "fit"));
        String text = text(element.get("text"), path + ".text", TEXT_MAX);
        variables(text, path + ".text", shape.variables());
        out.put("text", text);
        out.put("font", word(element.get("font"), path + ".font", FONTS));
        out.put("size", round(number(element.get("size"), path + ".size", 4, 200)));
        int weight = integer(element.get("weight"), path + ".weight", 100, 900);
        if (!WEIGHTS.contains(weight)) {
          throw new Invalid(path + ".weight");
        }
        out.put("weight", weight);
        out.put("color", color(element.get("color"), path + ".color"));
        out.put(
            "letterSpacing",
            round(number(element.get("letterSpacing"), path + ".letterSpacing", -0.2, 2)));
        out.put(
            "lineHeight", round(number(element.get("lineHeight"), path + ".lineHeight", 0.8, 3)));
        out.put("align", word(element.get("align"), path + ".align", ALIGNS));
        out.put("fit", bool(element.get("fit"), path + ".fit"));
      }
      case "image" -> {
        keys.addAll(List.of("src", "role", "fit", "opacity", "lockRatio"));
        lockRatio(element, out, path);
        JsonNode src = element.get("src");
        if (src == null || src.isNull()) {
          out.putNull("src");
        } else {
          if (++images[0] > IMAGES_MAX) {
            throw new Invalid(path + ".src");
          }
          out.put("src", image(src, path + ".src"));
        }
        out.put("role", word(element.get("role"), path + ".role", IMAGE_ROLES));
        out.put("fit", word(element.get("fit"), path + ".fit", IMAGE_FITS));
        out.put("opacity", round(number(element.get("opacity"), path + ".opacity", 0, 1)));
      }
      case "line" -> {
        keys.addAll(List.of("color", "thickness"));
        out.put("color", color(element.get("color"), path + ".color"));
        out.put("thickness", round(number(element.get("thickness"), path + ".thickness", 0.1, 5)));
      }
      case "rect" -> {
        keys.addAll(List.of("fill", "stroke", "strokeWidth", "radius", "lockRatio"));
        lockRatio(element, out, path);
        out.put("fill", colorOrNone(element.get("fill"), path + ".fill"));
        out.put("stroke", colorOrNone(element.get("stroke"), path + ".stroke"));
        out.put(
            "strokeWidth", round(number(element.get("strokeWidth"), path + ".strokeWidth", 0, 5)));
        out.put("radius", round(number(element.get("radius"), path + ".radius", 0, 50)));
      }
      case "timetable" -> {
        keys.addAll(
            List.of(
                "size",
                "color",
                "startHour",
                "endHour",
                "fill",
                "headFill",
                "headColor",
                "stroke"));
        out.put("size", round(number(element.get("size"), path + ".size", 4, 20)));
        out.put("color", color(element.get("color"), path + ".color"));
        // Cell, date-row and line colours (2026-12-10). Optional: a template saved before them has
        // none and the screen draws the defaults (#f3f3f3, #eeeeee, #999999; date text = color), so
        // no migration.
        for (String key : List.of("fill", "headFill", "headColor", "stroke")) {
          JsonNode given = element.get(key);
          if (given != null && !given.isNull()) {
            out.put(key, color(given, path + "." + key));
          }
        }
        int start = integer(element.get("startHour"), path + ".startHour", 0, 23);
        int end = integer(element.get("endHour"), path + ".endHour", start + 1, 30);
        out.put("startHour", start);
        out.put("endHour", end);
      }
      // The three of a sign (DEC-187): who is in the room, the way to a place and a drawn
      // background.
      case "roster" -> {
        keys.addAll(List.of("font", "weight", "size", "color", "align", "group"));
        out.put("font", word(element.get("font"), path + ".font", FONTS));
        int weight = integer(element.get("weight"), path + ".weight", 100, 900);
        if (!WEIGHTS.contains(weight)) {
          throw new Invalid(path + ".weight");
        }
        out.put("weight", weight);
        out.put("size", round(number(element.get("size"), path + ".size", 4, 200)));
        out.put("color", color(element.get("color"), path + ".color"));
        out.put("align", word(element.get("align"), path + ".align", ALIGNS));
        out.put("group", bool(element.get("group"), path + ".group"));
      }
      case "arrow" -> {
        keys.add("color");
        out.put("color", color(element.get("color"), path + ".color"));
      }
      case "art" -> {
        keys.addAll(List.of("art", "color"));
        out.put("art", word(element.get("art"), path + ".art", ARTS));
        out.put("color", color(element.get("color"), path + ".color"));
      }
      default -> throw new Invalid(path + ".type");
    }
    for (String key : element.propertyNames()) {
      if (!keys.contains(key)) {
        throw new Invalid(path + "." + key);
      }
    }
    return out;
  }

  /**
   * Optional "keep the width:height when resizing" (2026-12-10). Absent means the screen's default
   * (on for a logo or image, off for a background or a rectangle), so older templates need nothing.
   */
  private static void lockRatio(JsonNode element, ObjectNode out, String path) {
    JsonNode given = element.get("lockRatio");
    if (given != null && !given.isNull()) {
      out.put("lockRatio", bool(given, path + ".lockRatio"));
    }
  }

  /** Every {@code {…}} in {@code text} is a known variable. */
  static void variables(String text, String path) {
    variables(text, path, VARIABLES);
  }

  private static void variables(String text, String path, List<String> known) {
    Matcher m = VARIABLE.matcher(text);
    while (m.find()) {
      if (!known.contains(m.group(1))) {
        throw new Invalid(path);
      }
    }
  }

  /** A PNG, JPEG or WebP as a data URL, within {@link #IMAGE_BYTES_MAX}. */
  public static String image(JsonNode value, String path) {
    if (value == null || !value.isString()) {
      throw new Invalid(path);
    }
    String url = value.asString();
    if (url.length() > (IMAGE_BYTES_MAX / 3 + 1) * 4 + 40) {
      throw new Invalid(path);
    }
    Matcher m = DATA_URL.matcher(url);
    if (!m.matches()) {
      throw new Invalid(path);
    }
    byte[] bytes;
    try {
      bytes = Base64.getDecoder().decode(m.group(2));
    } catch (IllegalArgumentException e) {
      throw new Invalid(path);
    }
    if (bytes.length == 0 || bytes.length > IMAGE_BYTES_MAX || !looksLike(m.group(1), bytes)) {
      throw new Invalid(path);
    }
    return url;
  }

  /** The file's first bytes match the type it claims (SVG is never taken: it can carry script). */
  public static boolean looksLikeImage(String mediaType, byte[] bytes) {
    return looksLike(mediaType, bytes);
  }

  static boolean looksLike(String mediaType, byte[] b) {
    return switch (mediaType) {
      case "image/jpeg" ->
          b.length > 3 && (b[0] & 0xff) == 0xff && (b[1] & 0xff) == 0xd8 && (b[2] & 0xff) == 0xff;
      case "image/png" ->
          b.length > 8
              && Arrays.equals(
                  Arrays.copyOf(b, 8),
                  new byte[] {(byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n'});
      case "image/webp" ->
          b.length > 12
              && b[0] == 'R'
              && b[1] == 'I'
              && b[2] == 'F'
              && b[3] == 'F'
              && b[8] == 'W'
              && b[9] == 'E'
              && b[10] == 'B'
              && b[11] == 'P';
      default -> false;
    };
  }

  public static ObjectNode object(JsonNode value, String path) {
    if (value == null || !value.isObject()) {
      throw new Invalid(path);
    }
    return (ObjectNode) value;
  }

  public static void only(ObjectNode node, String path, String... keys) {
    Set<String> allowed = Set.of(keys);
    for (String key : node.propertyNames()) {
      if (!allowed.contains(key)) {
        throw new Invalid(path + "." + key);
      }
    }
  }

  public static double number(JsonNode value, String path, double min, double max) {
    if (value == null || !value.isNumber()) {
      throw new Invalid(path);
    }
    double v = value.doubleValue();
    if (!Double.isFinite(v) || v < min || v > max) {
      throw new Invalid(path);
    }
    return v;
  }

  private static int integer(JsonNode value, String path, int min, int max) {
    if (value == null || !value.isIntegralNumber() || !value.canConvertToInt()) {
      throw new Invalid(path);
    }
    int v = value.intValue();
    if (v < min || v > max) {
      throw new Invalid(path);
    }
    return v;
  }

  public static boolean bool(JsonNode value, String path) {
    if (value == null || !value.isBoolean()) {
      throw new Invalid(path);
    }
    return value.booleanValue();
  }

  public static String text(JsonNode value, String path, int max) {
    if (value == null || !value.isString()) {
      throw new Invalid(path);
    }
    String text = value.asString();
    if (text.codePointCount(0, text.length()) > max) {
      throw new Invalid(path);
    }
    return text;
  }

  public static String word(JsonNode value, String path, Set<String> allowed) {
    if (value == null || !value.isString() || !allowed.contains(value.asString())) {
      throw new Invalid(path);
    }
    return value.asString();
  }

  public static String color(JsonNode value, String path) {
    if (value == null || !value.isString() || !COLOR.matcher(value.asString()).matches()) {
      throw new Invalid(path);
    }
    return value.asString().toLowerCase(Locale.ROOT);
  }

  private static String colorOrNone(JsonNode value, String path) {
    if (value != null && value.isString() && "none".equals(value.asString())) {
      return "none";
    }
    return color(value, path);
  }

  /** Two decimals: enough for 0.01 mm and keeps the stored JSON short. */
  static double round(double value) {
    return Math.round(value * 100) / 100.0;
  }
}
