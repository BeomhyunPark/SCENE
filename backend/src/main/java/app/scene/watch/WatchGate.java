package app.scene.watch;

import app.scene.identity.OperatorPrincipal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Locale;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.stereotype.Component;

/**
 * Opens the overview to one account at one address (#1390). The email is the session's, which only
 * a verified Google sign-in sets, so knowing the address alone opens nothing.
 */
@Component
@EnableConfigurationProperties(WatchProperties.class)
class WatchGate {

  private static final Logger log = LoggerFactory.getLogger(WatchGate.class);

  private final WatchProperties properties;

  WatchGate(WatchProperties properties) {
    this.properties = properties;
    if (!properties.open() && !(properties.email().isEmpty() && properties.key().isEmpty())) {
      log.warn(
          "watch overview is closed: set both SCENE_WATCH_EMAIL and SCENE_WATCH_KEY ({}+ characters)",
          WatchProperties.KEY_MIN);
    }
  }

  boolean opens(OperatorPrincipal principal, String key) {
    if (!properties.open() || principal.email() == null) {
      return false;
    }
    boolean account = same(lower(properties.email()), lower(principal.email()));
    boolean address = same(properties.key(), key);
    return account && address;
  }

  private static String lower(String email) {
    return email.strip().toLowerCase(Locale.ROOT);
  }

  private static boolean same(String expected, String actual) {
    return MessageDigest.isEqual(
        expected.getBytes(StandardCharsets.UTF_8), actual.getBytes(StandardCharsets.UTF_8));
  }
}
