package app.scene.event.notification.push;

import java.time.Duration;
import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Web push to participants (D7, DEC-098). {@code vapidPublicKey} and {@code vapidPrivateKey} are
 * the server's VAPID key pair in unpadded base64url (65-byte uncompressed P-256 point, 32-byte
 * private value; docs/devops/home-server.md says how to make them). Both blank, either missing,
 * malformed or not a pair: push is off and the server still starts (nothing else depends on it).
 * {@code subject} is the VAPID {@code sub} claim, an {@code https:} or {@code mailto:} contact.
 * {@code ttl} is how long a push service keeps a message for a phone that is off. {@code threads}
 * send in parallel outside the request. {@code allowedHosts} are the push services a subscription
 * may point at (a host or a parent domain), so a participant cannot make the server call any other
 * address.
 */
@ConfigurationProperties("scene.push")
public record PushProperties(
    String vapidPublicKey,
    String vapidPrivateKey,
    String subject,
    Duration ttl,
    Duration timeout,
    Integer threads,
    Integer queue,
    Integer devicesPerParticipant,
    List<String> allowedHosts) {

  public static final List<String> DEFAULT_HOSTS =
      List.of(
          "fcm.googleapis.com",
          "push.services.mozilla.com",
          "push.apple.com",
          "notify.windows.com");

  public PushProperties {
    vapidPublicKey = vapidPublicKey == null ? "" : vapidPublicKey.strip();
    vapidPrivateKey = vapidPrivateKey == null ? "" : vapidPrivateKey.strip();
    subject = subject == null ? "" : subject.strip();
    ttl = ttl == null ? Duration.ofHours(12) : ttl;
    timeout = timeout == null ? Duration.ofSeconds(10) : timeout;
    threads = threads == null || threads < 1 ? 4 : Math.min(threads, 32);
    queue = queue == null || queue < 1 ? 5000 : queue;
    devicesPerParticipant =
        devicesPerParticipant == null || devicesPerParticipant < 1 ? 5 : devicesPerParticipant;
    allowedHosts =
        allowedHosts == null || allowedHosts.isEmpty()
            ? DEFAULT_HOSTS
            : allowedHosts.stream().map(String::strip).filter(h -> !h.isEmpty()).toList();
  }
}
