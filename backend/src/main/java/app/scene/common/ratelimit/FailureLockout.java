package app.scene.common.ratelimit;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.springframework.stereotype.Component;

/**
 * Process-local failure lock that escalates. Every {@code limit}-th failure a key keeps locks it;
 * stage n lasts {@code durations[n-1]} (the last one is reused past the end). A key keeps its
 * failures and its stage until {@code window} passes with no failure and no lock, so guessing
 * slowly or between the owner's sign-ins adds up the same as guessing fast (#1021). A success
 * clears only the failures of the last few minutes ({@link #succeeded}); {@link #reset} clears
 * everything. State lives in memory and starts from zero after a restart (DEC-078). {@link
 * #clear()} exists for tests.
 *
 * <p>A key is forgotten once it has nothing left to remember: its last lock ended more than {@code
 * window} ago and its last failure is older than {@code window} (#418). A sweep removes such keys
 * at most once every {@link #SWEEP_INTERVAL}, from inside {@link #fail}, so keys stop piling up
 * during a deployment freeze when nothing restarts.
 */
@Component
public class FailureLockout {

  /** How often {@link #fail} sweeps forgotten keys. One pass is a scan of the map. */
  static final Duration SWEEP_INTERVAL = Duration.ofMinutes(1);

  private final Clock clock;
  private final Map<String, Entry> entries = new HashMap<>();
  private Instant nextSweepAt = Instant.MIN;

  public FailureLockout(Clock clock) {
    this.clock = clock;
  }

  /** The time left on a lock, or empty when the key is open. */
  public synchronized Optional<Duration> lockedFor(String key) {
    Entry entry = entries.get(key);
    if (entry == null || entry.lockedUntil == null) {
      return Optional.empty();
    }
    Instant now = clock.instant();
    if (!now.isBefore(entry.lockedUntil)) {
      entry.lockedUntil = null;
      return Optional.empty();
    }
    return Optional.of(Duration.between(now, entry.lockedUntil));
  }

  /**
   * Records one failure. Returns the lock stage this failure started (1 for the first lock the key
   * remembers, 2 for the second, …), or 0 when it did not lock.
   */
  public synchronized int fail(String key, int limit, List<Duration> durations, Duration window) {
    Instant now = clock.instant();
    sweepIfDue(now);
    Entry entry = entries.get(key);
    if (entry == null || entry.expired(now)) {
      // An expired key that the sweep has not reached yet behaves exactly like a removed one.
      entry = new Entry();
      entries.put(key, entry);
    }
    entry.failures.addLast(now);
    entry.keepUntil(now.plus(window));
    if (entry.failures.size() < limit) {
      return 0;
    }
    entry.failures.clear();
    entry.stage++;
    Duration duration = durations.get(Math.min(entry.stage, durations.size()) - 1);
    entry.lockedUntil = now.plus(duration);
    entry.keepUntil(entry.lockedUntil.plus(window));
    return entry.stage;
  }

  /**
   * A success. Clears only the failures not yet locked that are younger than {@code recent}, the
   * ones the person who just succeeded most likely made; older failures and the stage stay, so a
   * sign-in by the owner does not wipe out someone else's guesses (#1021).
   */
  public synchronized void succeeded(String key, Duration recent) {
    Entry entry = entries.get(key);
    if (entry == null) {
      return;
    }
    Instant cutoff = clock.instant().minus(recent);
    while (!entry.failures.isEmpty() && entry.failures.peekLast().isAfter(cutoff)) {
      entry.failures.removeLast();
    }
  }

  /** Forgets the key: failures, lock and lock stage. */
  public synchronized void reset(String key) {
    entries.remove(key);
  }

  /** Removes every key with nothing left to remember now. {@link #fail} calls it once a minute. */
  public synchronized void purgeExpired() {
    Instant now = clock.instant();
    entries.values().removeIf(entry -> entry.expired(now));
    nextSweepAt = now.plus(SWEEP_INTERVAL);
  }

  /** Keys held in memory, forgotten or not yet swept. For tests and diagnostics. */
  public synchronized int size() {
    return entries.size();
  }

  public synchronized void clear() {
    entries.clear();
  }

  private void sweepIfDue(Instant now) {
    if (!now.isBefore(nextSweepAt)) {
      purgeExpired();
    }
  }

  private static final class Entry {
    /** Times of the failures since the last lock, oldest first; fewer than the limit. */
    private final ArrayDeque<Instant> failures = new ArrayDeque<>(4);

    private Instant lockedUntil;
    private int stage;

    /** The latest of: last lock end + window, last failure + window. */
    private Instant expiresAt = Instant.MIN;

    private void keepUntil(Instant until) {
      if (until.isAfter(expiresAt)) {
        expiresAt = until;
      }
    }

    private boolean expired(Instant now) {
      return !now.isBefore(expiresAt);
    }
  }
}
