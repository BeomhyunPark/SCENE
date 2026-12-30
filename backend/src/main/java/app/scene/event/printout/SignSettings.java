package app.scene.event.printout;

import app.scene.common.permission.Permission;
import app.scene.event.design.EventDesignKind;
import app.scene.event.nametag.NameTagTemplateSchema;
import app.scene.event.nametag.NameTagTemplateSchema.Invalid;
import java.util.HashSet;
import java.util.Set;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.JsonNodeFactory;
import tools.jackson.databind.node.ObjectNode;

/**
 * 안내 표지에서 고른 것 (DEC-187, api.md "안내 표지"): the design and its colour for every sign, the paper and
 * roster of each kind, and the places the operator pointed or added. The rooms, vehicles, groups
 * and people are never here: the screen reads them from the printout each time.
 */
@Component
public class SignSettings implements EventDesignKind {

  static final Set<String> DESIGNS =
      Set.of("photo", "tag", "sunrise", "night", "leaf", "rainbow", "ridge");
  static final Set<String> SIZES = Set.of("a4", "a5", "tent");
  static final Set<String> WAYS = Set.of("left", "up", "right", "down", "none");
  static final int PLACES_MAX = 60;
  static final int PLACE_MAX = 100;

  @Override
  public String name() {
    return "signs";
  }

  @Override
  public Permission read() {
    return Permission.PARTICIPANT_READ;
  }

  @Override
  public Permission write() {
    return Permission.PARTICIPANT_READ;
  }

  @Override
  public ObjectNode check(JsonNode document) {
    ObjectNode root = NameTagTemplateSchema.object(document, "signs");
    NameTagTemplateSchema.only(root, "signs", "design", "color", "each", "kinds", "places");
    ObjectNode out = JsonNodeFactory.instance.objectNode();
    choice(out, "design", root.get("design"), "design", DESIGNS);
    JsonNode color = root.get("color");
    if (color == null || color.isNull()) {
      out.putNull("color");
    } else {
      out.put("color", NameTagTemplateSchema.color(color, "color"));
    }
    out.put("each", NameTagTemplateSchema.bool(root.get("each"), "each"));

    ObjectNode kinds = NameTagTemplateSchema.object(root.get("kinds"), "kinds");
    NameTagTemplateSchema.only(kinds, "kinds", SignTemplates.KINDS.toArray(String[]::new));
    ObjectNode outKinds = out.putObject("kinds");
    for (String kind : SignTemplates.KINDS) {
      String at = "kinds." + kind;
      ObjectNode given = NameTagTemplateSchema.object(kinds.get(kind), at);
      NameTagTemplateSchema.only(given, at, "roster", "size", "custom");
      ObjectNode one = outKinds.putObject(kind);
      one.put("roster", NameTagTemplateSchema.bool(given.get("roster"), at + ".roster"));
      one.put("size", NameTagTemplateSchema.word(given.get("size"), at + ".size", SIZES));
      one.put("custom", NameTagTemplateSchema.bool(given.get("custom"), at + ".custom"));
    }

    JsonNode places = root.get("places");
    if (places == null || !places.isArray() || places.size() > PLACES_MAX) {
      throw new Invalid("places");
    }
    ArrayNode outPlaces = out.putArray("places");
    Set<String> names = new HashSet<>();
    for (int i = 0; i < places.size(); i++) {
      String at = "places[" + i + "]";
      ObjectNode given = NameTagTemplateSchema.object(places.get(i), at);
      NameTagTemplateSchema.only(given, at, "name", "way", "added");
      String name = NameTagTemplateSchema.text(given.get("name"), at + ".name", PLACE_MAX).strip();
      if (name.isEmpty() || !names.add(name)) {
        throw new Invalid(at + ".name");
      }
      ObjectNode one = outPlaces.addObject();
      one.put("name", name);
      one.put("way", NameTagTemplateSchema.word(given.get("way"), at + ".way", WAYS));
      one.put("added", NameTagTemplateSchema.bool(given.get("added"), at + ".added"));
    }
    return out;
  }

  /** A word of {@code allowed}, or null while the operator has not chosen. */
  private static void choice(
      ObjectNode out, String key, JsonNode value, String path, Set<String> allowed) {
    if (value == null || value.isNull()) {
      out.putNull(key);
    } else {
      out.put(key, NameTagTemplateSchema.word(value, path, allowed));
    }
  }
}
