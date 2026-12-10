package app.scene.identity;

import app.scene.identity.mapper.UserMapper;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/**
 * Keeps {@code users.last_active_at} for operator lists (#955). Every authenticated operator
 * request calls {@link #touch}, but the row is written at most once per {@link #WRITE_INTERVAL} per
 * user, so the column is accurate to about a minute. The last write time is held in memory; after a
 * restart the first request of each user writes again. A failed write is logged and never fails the
 * request.
 */
@Component
public class LastActivityRecorder {

  /** How long a write covers. The screen's 5-minute 접속 중 window is well above this. */
  public static final Duration WRITE_INTERVAL = Duration.ofMinutes(1);

  private static final Logger log = LoggerFactory.getLogger(LastActivityRecorder.class);

  private final UserMapper users;
  private final Clock clock;
  private final ConcurrentMap<UUID, Instant> written = new ConcurrentHashMap<>();

  public LastActivityRecorder(UserMapper users, Clock clock) {
    this.users = users;
    this.clock = clock;
  }

  /** Records activity now. Returns whether this call wrote the row. */
  public boolean touch(UUID userId) {
    Instant now = clock.instant();
    boolean[] due = {false};
    written.compute(
        userId,
        (id, last) -> {
          if (last != null && now.isBefore(last.plus(WRITE_INTERVAL))) {
            return last;
          }
          due[0] = true;
          return now;
        });
    if (!due[0]) {
      return false;
    }
    try {
      users.touchLastActive(userId, now);
      return true;
    } catch (RuntimeException e) {
      // Let the next request try again.
      written.remove(userId, now);
      log.warn("last activity write failed for user {}", userId, e);
      return false;
    }
  }
}
