package app.scene.event.printout;

import app.scene.common.permission.Permission;
import app.scene.event.design.EventDesignKind;
import app.scene.event.nametag.NameTagTemplateSchema;
import app.scene.event.nametag.NameTagTemplateSchema.Invalid;
import java.util.UUID;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.JsonNodeFactory;
import tools.jackson.databind.node.ObjectNode;

/**
 * The border an AI design painted for the signs (DEC-190 §14, api.md "안내 표지"), with the letters
 * that read in its middle. {@code poster} is the event's poster it was painted with: once the
 * operator puts up another poster, the screen no longer uses it. {@code panel} is a plain sheet
 * behind the words, null when the middle is calm enough without one.
 */
@Component
public class SignFrame implements EventDesignKind {

  @Override
  public String name() {
    return "sign-frame";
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
    ObjectNode root = NameTagTemplateSchema.object(document, "frame");
    NameTagTemplateSchema.only(root, "frame", "poster", "art", "name", "text", "panel");
    ObjectNode out = JsonNodeFactory.instance.objectNode();
    out.put("poster", uuid(root.get("poster")));
    out.put("art", NameTagTemplateSchema.image(root.get("art"), "art"));
    out.put("name", NameTagTemplateSchema.color(root.get("name"), "name"));
    out.put("text", NameTagTemplateSchema.color(root.get("text"), "text"));
    JsonNode panel = root.get("panel");
    if (panel == null || panel.isNull()) {
      out.putNull("panel");
    } else {
      out.put("panel", NameTagTemplateSchema.color(panel, "panel"));
    }
    return out;
  }

  private static String uuid(JsonNode value) {
    try {
      return UUID.fromString(NameTagTemplateSchema.text(value, "poster", 36)).toString();
    } catch (IllegalArgumentException e) {
      throw new Invalid("poster");
    }
  }
}
