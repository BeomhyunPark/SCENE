package app.scene.identity.passkey;

import java.time.Duration;
import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * {@code required}: operator APIs answer {@code 403 PASSKEY_REQUIRED} until the session confirmed a
 * passkey, and again after {@code idle} without input. {@code rpId} is the site's host name and
 * {@code origins} the addresses the browser may sign for.
 */
@ConfigurationProperties(prefix = "scene.passkey")
public record PasskeyProperties(
    boolean required, String rpId, List<String> origins, Duration idle) {

  public PasskeyProperties {
    if (rpId == null || rpId.isBlank()) {
      throw new IllegalArgumentException("scene.passkey.rp-id is required");
    }
    origins = origins == null ? List.of() : List.copyOf(origins);
    if (idle == null || idle.isNegative() || idle.isZero()) {
      idle = Duration.ofMinutes(30);
    }
  }
}
