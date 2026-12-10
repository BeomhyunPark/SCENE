package app.scene.common.invitation;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.ratelimit.InMemoryRateLimiter;
import java.time.Duration;
import org.springframework.stereotype.Component;

/**
 * Caps how often create and resend may issue an invitation to the same address on the same target,
 * so one account cannot pour mail onto one address. There is no per-account ceiling: inviting many
 * different addresses is allowed. Past the ceiling the answer is {@code 429 RATE_LIMITED} and
 * nothing is superseded, saved, or sent. The numbers are provisional.
 */
@Component
public class InvitationSendLimit {

  static final Duration ADDRESS_WINDOW = Duration.ofMinutes(10);
  static final int ADDRESS_LIMIT = 5;

  private final InMemoryRateLimiter limiter;

  public InvitationSendLimit(InMemoryRateLimiter limiter) {
    this.limiter = limiter;
  }

  /** Counts one issue and throws {@code RATE_LIMITED} when the ceiling is already reached. */
  public void acquire(String targetKey, String email) {
    String addressKey = "invite-address:" + targetKey + ":" + email;
    if (limiter.count(addressKey, ADDRESS_WINDOW) >= ADDRESS_LIMIT) {
      throw new SceneException(ErrorCode.RATE_LIMITED);
    }
    limiter.acquire(addressKey, ADDRESS_WINDOW);
  }
}
