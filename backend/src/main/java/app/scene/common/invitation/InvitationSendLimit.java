package app.scene.common.invitation;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.ratelimit.InMemoryRateLimiter;
import java.time.Duration;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * Caps how often create and resend may issue an invitation, so one account cannot pour mail onto
 * one address or use up the sender's daily quota. Two ceilings, both generous for real use: the
 * same address on the same target, and everything one account sends in a day. Past either one the
 * answer is {@code 429 RATE_LIMITED} and nothing is superseded, saved, or sent. The numbers are
 * provisional.
 */
@Component
public class InvitationSendLimit {

  static final Duration ADDRESS_WINDOW = Duration.ofMinutes(10);
  static final int ADDRESS_LIMIT = 5;
  static final Duration ACCOUNT_WINDOW = Duration.ofHours(24);
  static final int ACCOUNT_LIMIT = 100;

  private final InMemoryRateLimiter limiter;

  public InvitationSendLimit(InMemoryRateLimiter limiter) {
    this.limiter = limiter;
  }

  /** Counts one issue and throws {@code RATE_LIMITED} when a ceiling is already reached. */
  public void acquire(UUID actorId, String targetKey, String email) {
    String addressKey = "invite-address:" + targetKey + ":" + email;
    String accountKey = "invite-account:" + actorId;
    if (limiter.count(addressKey, ADDRESS_WINDOW) >= ADDRESS_LIMIT
        || limiter.count(accountKey, ACCOUNT_WINDOW) >= ACCOUNT_LIMIT) {
      throw new SceneException(ErrorCode.RATE_LIMITED);
    }
    limiter.acquire(addressKey, ADDRESS_WINDOW);
    limiter.acquire(accountKey, ACCOUNT_WINDOW);
  }
}
