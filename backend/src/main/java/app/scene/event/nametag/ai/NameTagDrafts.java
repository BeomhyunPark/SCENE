package app.scene.event.nametag.ai;

import app.scene.event.nametag.NameTagTemplateSchema;
import java.util.ArrayList;
import java.util.List;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.JsonNodeFactory;
import tools.jackson.databind.node.ObjectNode;

/**
 * The code's check of what the model drew (DEC-119 Follow-up §6). Each element the model wrote is
 * turned into the template shape with only the fields its type uses, and the whole side goes
 * through {@link NameTagTemplateSchema}: an element outside the card, with an unknown variable, or
 * with any other value out of range is dropped and counted. A draft left with no element on either
 * side is dropped too. Image places never carry a picture: the operator uploads it.
 */
public final class NameTagDrafts {

  /** One checked draft. {@code template} passed {@link NameTagTemplateSchema#check}. */
  public record Checked(String name, ObjectNode template, int dropped) {}

  private NameTagDrafts() {}

  static List<Checked> check(List<NameTagModel.Draft> drafts, double width, double height) {
    List<Checked> out = new ArrayList<>();
    if (drafts == null) {
      return out;
    }
    for (NameTagModel.Draft draft : drafts) {
      if (draft == null) {
        continue;
      }
      int[] dropped = {0};
      ObjectNode template = JsonNodeFactory.instance.objectNode();
      template.put("schema", NameTagTemplateSchema.SCHEMA);
      ObjectNode card = template.putObject("card");
      card.put("widthMm", width);
      card.put("heightMm", height);
      template.set("front", side(draft.front(), "f", width, height, dropped));
      template.set("back", side(draft.back(), "b", width, height, dropped));
      if (template.get("front").get("elements").isEmpty()
          && template.get("back").get("elements").isEmpty()) {
        continue;
      }
      ObjectNode checked;
      try {
        checked = NameTagTemplateSchema.check(template);
      } catch (NameTagTemplateSchema.Invalid e) {
        continue;
      }
      String name = draft.name() == null ? "" : draft.name().strip();
      if (name.codePointCount(0, name.length()) > 30) {
        name = name.substring(0, name.offsetByCodePoints(0, 30));
      }
      out.add(new Checked(name, checked, dropped[0]));
    }
    return out;
  }

  private static ObjectNode side(
      NameTagModel.Side side, String prefix, double width, double height, int[] dropped) {
    ObjectNode raw = JsonNodeFactory.instance.objectNode();
    String background = side == null ? null : side.background();
    raw.put("background", background == null ? "#ffffff" : background);
    ArrayNode elements = raw.putArray("elements");
    if (side != null && side.elements() != null) {
      int n = 0;
      for (NameTagModel.Element element : side.elements()) {
        if (element != null) {
          elements.add(element(element, prefix + "-" + ++n));
        }
      }
    }
    try {
      return NameTagTemplateSchema.side(raw, prefix, width, height, new int[1], true, dropped);
    } catch (NameTagTemplateSchema.Invalid e) {
      // A broken background or more elements than a side may hold: the side is empty.
      dropped[0] += elements.size();
      ObjectNode empty = JsonNodeFactory.instance.objectNode();
      empty.put("background", "#ffffff");
      empty.putArray("elements");
      return empty;
    }
  }

  private static ObjectNode element(NameTagModel.Element e, String id) {
    ObjectNode out = JsonNodeFactory.instance.objectNode();
    String type = e.type() == null ? "" : e.type().strip();
    out.put("id", id);
    out.put("type", type);
    out.put("x", e.x());
    out.put("y", e.y());
    out.put("w", e.w());
    out.put("h", e.h());
    String color = e.color() == null || e.color().isBlank() ? "#111111" : e.color().strip();
    switch (type) {
      case "text" -> {
        out.put("text", e.text() == null ? "" : e.text());
        out.put("font", e.font() == null ? "" : e.font().strip());
        out.put("size", e.size());
        out.put("weight", e.weight());
        out.put("color", color);
        out.put("letterSpacing", e.letterSpacing());
        out.put("lineHeight", 1.2);
        out.put("align", e.align() == null ? "" : e.align().strip());
        out.put("fit", e.fit());
      }
      case "image" -> {
        out.putNull("src");
        String role = e.imageRole() == null ? "" : e.imageRole().strip();
        out.put("role", role);
        out.put("fit", "background".equals(role) ? "cover" : "contain");
        out.put("opacity", 1.0);
      }
      case "line" -> {
        out.put("color", color);
        out.put("thickness", Math.max(0.1, Math.min(2, Math.min(e.w(), e.h()))));
      }
      case "rect" -> {
        out.put("fill", e.fill() == null || e.fill().isBlank() ? "none" : e.fill().strip());
        out.put("stroke", color);
        out.put("strokeWidth", 0.3);
        out.put("radius", 0.0);
      }
      case "timetable" -> {
        out.put("size", e.size() >= 4 && e.size() <= 20 ? e.size() : 6.0);
        out.put("color", color);
        // fill is the schedule cells' colour here; blank keeps the default grey.
        if (e.fill() != null && !e.fill().isBlank() && !"none".equals(e.fill().strip())) {
          out.put("fill", e.fill().strip());
        }
        out.put("startHour", 7);
        out.put("endHour", 26);
      }
      default -> {
        // Unknown type: the schema refuses it and it is dropped.
      }
    }
    return out;
  }
}
