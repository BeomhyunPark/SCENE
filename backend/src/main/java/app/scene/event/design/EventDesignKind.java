package app.scene.event.design;

import app.scene.common.permission.Permission;
import app.scene.event.nametag.NameTagTemplateSchema;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ObjectNode;

/**
 * One kind of design an event keeps ({@code event_designs}, V105). Each is a Spring bean, found by
 * {@link #name()}, so a new one is a new class: no migration and no change here.
 */
public interface EventDesignKind {

  /** The path segment and the stored {@code kind}: lower case letters and hyphens, up to 30. */
  String name();

  /** Who reads it. A 팀 member also needs the path in {@code TeamMemberGuard}. */
  Permission read();

  /** Who saves it. */
  Permission write();

  /**
   * The checked document with only the known keys, or {@link NameTagTemplateSchema.Invalid} with
   * the path of the wrong value. It must refuse anything that names a participant.
   */
  ObjectNode check(JsonNode document);
}
