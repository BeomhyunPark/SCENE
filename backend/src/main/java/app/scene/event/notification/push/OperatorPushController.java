package app.scene.event.notification.push;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.event.notification.push.mapper.OperatorPushSubscriptionMapper;
import app.scene.identity.OperatorPrincipal;
import java.time.Clock;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

/**
 * The operator's web push on this browser (#1214). Operator session; PUT and DELETE need CSRF. No
 * audit (the operator's own setting). Same bodies and answers as {@link ParticipantPushController}.
 *
 * <ul>
 *   <li>{@code GET /api/v1/operator/push}: {@code {available, publicKey}}.
 *   <li>{@code PUT /api/v1/operator/push-subscription}: the browser's {@code
 *       PushSubscription.toJSON()}. 204. Off: 404.
 *   <li>{@code DELETE /api/v1/operator/push-subscription}: {@code {endpoint}}. 204, also when there
 *       was none. The screen calls it before logout.
 * </ul>
 */
@RestController
public class OperatorPushController {

  private final ParticipantPush push;
  private final OperatorPushSubscriptionMapper subscriptions;
  private final PushProperties properties;
  private final Clock clock;

  public OperatorPushController(
      ParticipantPush push,
      OperatorPushSubscriptionMapper subscriptions,
      PushProperties properties,
      Clock clock) {
    this.push = push;
    this.subscriptions = subscriptions;
    this.properties = properties;
    this.clock = clock;
  }

  record PushInfo(boolean available, String publicKey) {}

  @GetMapping("/api/v1/operator/push")
  ResponseEntity<PushInfo> info() {
    actor();
    PushInfo info = new PushInfo(push.available(), push.publicKey().orElse(null));
    return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(info);
  }

  @PutMapping("/api/v1/operator/push-subscription")
  @Transactional
  ResponseEntity<Void> subscribe(@RequestBody(required = false) JsonNode body) {
    UUID userId = actor();
    if (!push.available()) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    PushSubscriptionInput input = PushSubscriptionInput.parse(body, properties);
    subscriptions.upsert(
        UUID.randomUUID(), userId, input.endpoint(), input.p256dh(), input.auth(), clock.instant());
    subscriptions.trim(userId, properties.devicesPerParticipant());
    return ResponseEntity.noContent().build();
  }

  @DeleteMapping("/api/v1/operator/push-subscription")
  ResponseEntity<Void> unsubscribe(@RequestBody(required = false) JsonNode body) {
    UUID userId = actor();
    subscriptions.deleteMine(userId, PushSubscriptionInput.endpoint(body, properties));
    return ResponseEntity.noContent().build();
  }

  private static UUID actor() {
    return OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication())
        .userId();
  }
}
