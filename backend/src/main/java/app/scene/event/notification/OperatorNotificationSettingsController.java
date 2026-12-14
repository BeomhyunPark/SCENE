package app.scene.event.notification;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.identity.OperatorPrincipal;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

/**
 * The operator's own notification switches in one event (#1212). Same access as the list ({@link
 * OperatorNotificationAccess}); only the session's own switches are read or changed. PUT needs
 * CSRF. No audit (a personal setting, like reading a notification).
 *
 * <ul>
 *   <li>{@code GET …/notification-settings}: {@code {off: [topic…]}}.
 *   <li>{@code PUT …/notification-settings/{topic}} with {@code {on: boolean}}: the same answer. An
 *       unknown topic is {@code 404}.
 * </ul>
 */
@RestController
public class OperatorNotificationSettingsController {

  record Settings(List<String> off) {}

  private final OperatorNotificationAccess access;
  private final OperatorNotificationSettings settings;

  public OperatorNotificationSettingsController(
      OperatorNotificationAccess access, OperatorNotificationSettings settings) {
    this.access = access;
    this.settings = settings;
  }

  @GetMapping("/api/v1/operator/events/{eventId}/notification-settings")
  ResponseEntity<Settings> get(@PathVariable UUID eventId) {
    NotificationRecipient recipient = access.open(actor(), eventId);
    return answer(recipient);
  }

  @PutMapping("/api/v1/operator/events/{eventId}/notification-settings/{topic}")
  ResponseEntity<Settings> put(
      @PathVariable UUID eventId,
      @PathVariable String topic,
      @RequestBody(required = false) JsonNode body) {
    NotificationRecipient recipient = access.open(actor(), eventId);
    OperatorNotificationTopic parsed =
        OperatorNotificationTopic.parse(topic)
            .orElseThrow(() -> new SceneException(ErrorCode.RESOURCE_NOT_FOUND));
    JsonNode on = body == null ? null : body.get("on");
    if (on == null || !on.isBoolean()) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "on"));
    }
    settings.set(recipient, parsed, on.asBoolean());
    return answer(recipient);
  }

  private ResponseEntity<Settings> answer(NotificationRecipient recipient) {
    return ResponseEntity.ok()
        .cacheControl(CacheControl.noStore())
        .body(new Settings(settings.off(recipient)));
  }

  private static UUID actor() {
    return OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication())
        .userId();
  }
}
