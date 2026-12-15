package app.scene.event.notification.push;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.event.notification.push.mapper.PushSubscriptionMapper;
import app.scene.event.participant.Digests;
import app.scene.event.participant.ParticipantSelf;
import app.scene.event.participant.ParticipantSessionCookie;
import jakarta.servlet.http.HttpServletRequest;
import java.time.Clock;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

/**
 * The participant's web push on this phone (D7 #582, DEC-098). Participant session cookie; PUT and
 * DELETE need CSRF. No audit (the participant's own setting, like reading a notification).
 *
 * <ul>
 *   <li>{@code GET /api/v1/participant/push}: {@code {available, publicKey}}. Off: {@code false}
 *       and {@code null}; the screen shows no button.
 *   <li>{@code PUT /api/v1/participant/push-subscription}: the browser's {@code
 *       PushSubscription.toJSON()} ({@code endpoint}, {@code keys.p256dh}, {@code keys.auth}). 204.
 *       The same endpoint moves to this session. Off: 404.
 *   <li>{@code DELETE /api/v1/participant/push-subscription}: {@code {endpoint}}. 204, also when
 *       there was none.
 * </ul>
 */
@RestController
public class ParticipantPushController {

  private final ParticipantSessionCookie sessions;
  private final ParticipantPush push;
  private final PushSubscriptionMapper subscriptions;
  private final PushProperties properties;
  private final Clock clock;

  public ParticipantPushController(
      ParticipantSessionCookie sessions,
      ParticipantPush push,
      PushSubscriptionMapper subscriptions,
      PushProperties properties,
      Clock clock) {
    this.sessions = sessions;
    this.push = push;
    this.subscriptions = subscriptions;
    this.properties = properties;
    this.clock = clock;
  }

  record PushInfo(boolean available, String publicKey) {}

  @GetMapping("/api/v1/participant/push")
  ResponseEntity<PushInfo> info(HttpServletRequest request) {
    sessions.requireSession(request);
    PushInfo info = new PushInfo(push.available(), push.publicKey().orElse(null));
    return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(info);
  }

  @PutMapping("/api/v1/participant/push-subscription")
  @Transactional
  ResponseEntity<Void> subscribe(
      @RequestBody(required = false) JsonNode body, HttpServletRequest request) {
    ParticipantSelf self = sessions.requireSession(request);
    if (!push.available()) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    PushSubscriptionInput input = PushSubscriptionInput.parse(body, properties);
    String tokenHash = Digests.sha256Hex(sessions.token(request));
    if (subscriptions.upsert(
            UUID.randomUUID(),
            tokenHash,
            input.endpoint(),
            input.p256dh(),
            input.auth(),
            clock.instant())
        == 0) {
      throw new SceneException(ErrorCode.AUTHENTICATION_REQUIRED);
    }
    subscriptions.trim(
        self.spaceId(), self.eventId(), self.participantId(), properties.devicesPerParticipant());
    return ResponseEntity.noContent().build();
  }

  @DeleteMapping("/api/v1/participant/push-subscription")
  ResponseEntity<Void> unsubscribe(
      @RequestBody(required = false) JsonNode body, HttpServletRequest request) {
    ParticipantSelf self = sessions.requireSession(request);
    subscriptions.deleteMine(
        self.spaceId(),
        self.eventId(),
        self.participantId(),
        PushSubscriptionInput.endpoint(body, properties));
    return ResponseEntity.noContent().build();
  }
}
