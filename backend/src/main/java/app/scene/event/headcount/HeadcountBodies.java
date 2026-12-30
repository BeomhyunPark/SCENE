package app.scene.event.headcount;

import app.scene.common.web.RequestBodies;
import java.util.UUID;
import tools.jackson.databind.JsonNode;

/** Request bodies of the 인원 확인 paths. */
final class HeadcountBodies {

  private HeadcountBodies() {}

  /** {@code {"present": true}}; anything else is {@code 400}. */
  static boolean present(JsonNode body) {
    JsonNode node = RequestBodies.field(body, "present");
    if (node == null || node.isNull()) {
      throw RequestBodies.invalid("present");
    }
    return RequestBodies.flag(node, "present");
  }

  /** {@code {"participantId": "…"}}, or null to have no 담당; a missing key is {@code 400}. */
  static UUID lead(JsonNode body) {
    if (body == null || !body.isObject() || !body.has("participantId")) {
      throw RequestBodies.invalid("participantId");
    }
    return RequestBodies.nullableUuid(body.get("participantId"), "participantId");
  }
}
