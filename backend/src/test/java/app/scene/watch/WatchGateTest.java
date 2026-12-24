package app.scene.watch;

import static org.assertj.core.api.Assertions.assertThat;

import app.scene.identity.OperatorPrincipal;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** A server that is not set up, or set up halfway, opens for no one (#1390). */
class WatchGateTest {

  private static final String KEY = "0123456789abcdef0123456789abcdef";

  private static boolean opens(String email, String key, String asked) {
    return new WatchGate(new WatchProperties(email, key))
        .opens(new OperatorPrincipal(UUID.randomUUID(), "이름", "me@example.com"), asked);
  }

  @Test
  void needsBothSettings() {
    assertThat(opens("me@example.com", KEY, KEY)).isTrue();
    assertThat(opens("", "", "")).isFalse();
    assertThat(opens(null, null, "")).isFalse();
    assertThat(opens("me@example.com", "", "")).isFalse();
    assertThat(opens("", KEY, KEY)).isFalse();
  }

  @Test
  void aShortKeyKeepsItClosed() {
    assertThat(opens("me@example.com", "short", "short")).isFalse();
  }

  @Test
  void theSettingsNeverPrint() {
    assertThat(new WatchProperties("me@example.com", KEY).toString())
        .doesNotContain("me@example.com", KEY);
  }
}
