package app.scene.event.printout;

import app.scene.common.permission.Permission;
import app.scene.event.design.EventDesignKind;
import app.scene.event.nametag.NameTagTemplateSchema;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.JsonNodeFactory;
import tools.jackson.databind.node.ObjectNode;

/**
 * The back of the booklet whose picture carries on from the front (DEC-190 §15, api.md "책자 표지").
 * {@code poster} is the event's poster it continues: under another poster the screen no longer uses
 * it. {@code design} says which design, with which letters, is in use, so 디자인 knows whether what it
 * shows is what the other screens have.
 */
@Component
public class BookletCover implements EventDesignKind {

  private static final int DESIGN_MAX = 80;

  @Override
  public String name() {
    return "booklet-cover";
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
    ObjectNode root = NameTagTemplateSchema.object(document, "cover");
    NameTagTemplateSchema.only(root, "cover", "poster", "design", "back");
    ObjectNode out = JsonNodeFactory.instance.objectNode();
    out.put("poster", SignFrame.uuid(root.get("poster")));
    out.put("design", NameTagTemplateSchema.text(root.get("design"), "design", DESIGN_MAX));
    out.put("back", NameTagTemplateSchema.image(root.get("back"), "back"));
    return out;
  }
}
