package app.scene.space.notification;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.identity.OperatorPrincipal;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

/**
 * The organization's notification list for its OWNER (#604). Operator session; POST needs CSRF.
 * Another role gets {@code 403 FORBIDDEN}. Responses are {@code Cache-Control: no-store}.
 */
@RestController
public class SpaceNotificationController {

  private final SpaceNotifications notifications;

  public SpaceNotificationController(SpaceNotifications notifications) {
    this.notifications = notifications;
  }

  @GetMapping("/api/v1/operator/spaces/{spaceId}/notifications")
  ResponseEntity<SpaceNotificationPage> list(
      @PathVariable UUID spaceId,
      @RequestParam(required = false) String before,
      @RequestParam(required = false) String limit) {
    return ResponseEntity.ok()
        .cacheControl(CacheControl.noStore())
        .body(notifications.page(actor(), spaceId, before, limit));
  }

  /** Body: exactly one of {@code {"notificationIds": [...]}} or {@code {"upToSeq": 12}}. */
  @PostMapping("/api/v1/operator/spaces/{spaceId}/notifications/read")
  ResponseEntity<Map<String, Integer>> read(
      @PathVariable UUID spaceId, @RequestBody(required = false) JsonNode body) {
    if (body == null || !body.isObject() || body.size() != 1) {
      throw invalid("body");
    }
    List<UUID> ids = null;
    Long upToSeq = null;
    if (body.has("notificationIds")) {
      JsonNode node = body.get("notificationIds");
      if (!node.isArray()) {
        throw invalid("notificationIds");
      }
      ids = new ArrayList<>();
      for (JsonNode id : node) {
        ids.add(uuid(id));
      }
    } else if (body.has("upToSeq")) {
      JsonNode node = body.get("upToSeq");
      if (!node.isIntegralNumber() || !node.canConvertToLong() || node.asLong() < 1) {
        throw invalid("upToSeq");
      }
      upToSeq = node.asLong();
    } else {
      throw invalid("body");
    }
    int unread = notifications.markRead(actor(), spaceId, ids, upToSeq);
    return ResponseEntity.ok()
        .cacheControl(CacheControl.noStore())
        .body(Map.of("unreadCount", unread));
  }

  private static UUID uuid(JsonNode node) {
    if (node == null || !node.isString()) {
      throw invalid("notificationIds");
    }
    try {
      return UUID.fromString(node.asString());
    } catch (IllegalArgumentException e) {
      throw invalid("notificationIds");
    }
  }

  private static SceneException invalid(String field) {
    return new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", field));
  }

  private static UUID actor() {
    return OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication())
        .userId();
  }
}
