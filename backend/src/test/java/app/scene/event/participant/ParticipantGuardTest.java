package app.scene.event.participant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.ratelimit.FailureLockout;
import app.scene.common.ratelimit.InMemoryRateLimiter;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.boot.context.properties.source.MapConfigurationPropertySource;

/**
 * #1021: someone who knows a participant's name, phone and birth year guesses the day through the
 * birth-date sign-in, from mid-December until the end of a January retreat (about 45 days, 365
 * candidate days). With the default numbers no pace of guessing, and no sign-in by the owner in
 * between, gets far; a participant who mistypes now and then is not kept out.
 */
class ParticipantGuardTest {

  private static final UUID EVENT = UUID.fromString("00000000-0000-0000-0000-000000001021");
  private static final String PHONE = "phone-key";
  private static final Duration SPAN = Duration.ofDays(45);

  /** At most this many guesses in {@link #SPAN}, about a fifth of the year. */
  private static final int MOST_GUESSES = 75;

  private final MutableClock clock = new MutableClock(Instant.parse("2026-12-15T00:00:00Z"));
  private final FailureLockout lockout = new FailureLockout(clock);
  private final ParticipantGuard guard =
      new ParticipantGuard(lockout, new InMemoryRateLimiter(clock), defaults());

  @Test
  void theLastStageDoesNotStartOverTheNextDay() {
    failFive();
    clock.advance(lockLeft());
    failFive();
    clock.advance(lockLeft());
    failFive();
    assertThat(lockLeft()).isEqualTo(Duration.ofHours(24));
    clock.advance(lockLeft());

    // The next day: five more wrong dates are not met with a five-minute lock.
    failFive();
    assertThat(lockLeft()).isGreaterThanOrEqualTo(Duration.ofHours(24));
  }

  @Test
  void theOwnersSignInDoesNotGiveTheGuesserAFreshStart() {
    failFive();
    clock.advance(lockLeft());
    failFive();
    clock.advance(lockLeft());
    for (int i = 0; i < 4; i++) {
      guard.failed(EVENT, PHONE, "10.0.0.1");
    }

    // The owner signs in later that day: the four guesses are not the owner's typos.
    clock.advance(Duration.ofHours(3));
    guard.succeeded(EVENT, PHONE);

    guard.failed(EVENT, PHONE, "10.0.0.1");
    assertThat(lockLeft()).isEqualTo(Duration.ofHours(24));
  }

  @Test
  void guessingAsFastAsTheLockAllows() {
    assertThat(guessFast()).isLessThanOrEqualTo(MOST_GUESSES);
  }

  @Test
  void guessingAFewADayNeverToReachALock() {
    for (int perDay = 1; perDay <= 4; perDay++) {
      assertThat(guessPerDay(perDay, false))
          .as("%d a day", perDay)
          .isLessThanOrEqualTo(MOST_GUESSES);
    }
  }

  @Test
  void guessingAfterEachOfTheOwnersSignIns() {
    for (int perDay = 1; perDay <= 4; perDay++) {
      assertThat(guessPerDay(perDay, true))
          .as("%d a day", perDay)
          .isLessThanOrEqualTo(MOST_GUESSES);
    }
  }

  @Test
  void guessingInBurstsAndWaitingToBeForgotten() {
    for (int burst = 1; burst <= 30; burst++) {
      assertThat(guessInBursts(burst)).as("bursts of %d", burst).isLessThanOrEqualTo(MOST_GUESSES);
    }
  }

  @Test
  void aParticipantWhoMistypesNowAndThenIsNotKeptOut() {
    // One or two wrong dates on a few days in December, then the right one each time.
    for (int day = 0; day < 3; day++) {
      wrong(2);
      guard.requirePhoneOpen(EVENT, PHONE);
      guard.succeeded(EVENT, PHONE);
      clock.advance(Duration.ofDays(3));
    }
    // Two weeks later, at the retreat: four wrong dates in a row still do not lock.
    clock.advance(Duration.ofDays(14));
    wrong(4);
    guard.requirePhoneOpen(EVENT, PHONE);
    // Five in a row lock for five minutes only.
    wrong(1);
    assertThat(lockLeft()).isEqualTo(Duration.ofMinutes(5));
  }

  @Test
  void anOperatorSettingTheBirthDateStartsTheStagesOver() {
    failFive();
    clock.advance(lockLeft());
    failFive();
    clock.advance(lockLeft());
    failFive();

    guard.unlocked(EVENT, PHONE);

    guard.requirePhoneOpen(EVENT, PHONE);
    failFive();
    assertThat(lockLeft()).isEqualTo(Duration.ofMinutes(5));
  }

  private int guessFast() {
    int guesses = 0;
    Instant end = clock.instant().plus(SPAN);
    while (clock.instant().isBefore(end)) {
      Duration left = lockLeftOrZero();
      if (!left.isZero()) {
        clock.advance(left);
        continue;
      }
      guard.failed(EVENT, PHONE, "10.0.0.1");
      guesses++;
    }
    return guesses;
  }

  /** {@code perDay} guesses each day when open; the owner may sign in right before them. */
  private int guessPerDay(int perDay, boolean ownerSignsInFirst) {
    int guesses = 0;
    Instant end = clock.instant().plus(SPAN);
    while (clock.instant().isBefore(end)) {
      if (ownerSignsInFirst && lockLeftOrZero().isZero()) {
        guard.succeeded(EVENT, PHONE);
      }
      for (int i = 0; i < perDay && lockLeftOrZero().isZero(); i++) {
        guard.failed(EVENT, PHONE, "10.0.0.1");
        guesses++;
      }
      clock.advance(Duration.ofDays(1));
    }
    return guesses;
  }

  /** {@code burst} guesses as fast as the lock allows, then quiet until the phone is forgotten. */
  private int guessInBursts(int burst) {
    int guesses = 0;
    int inBurst = 0;
    Instant end = clock.instant().plus(SPAN);
    while (clock.instant().isBefore(end)) {
      Duration left = lockLeftOrZero();
      if (!left.isZero()) {
        clock.advance(left);
        continue;
      }
      if (inBurst == burst) {
        clock.advance(Duration.ofHours(1));
        if (lockout.size() > 0) {
          lockout.purgeExpired();
        }
        if (lockout.size() == 0) {
          inBurst = 0;
        }
        continue;
      }
      guard.failed(EVENT, PHONE, "10.0.0.1");
      guesses++;
      inBurst++;
    }
    lockout.clear();
    return guesses;
  }

  private void wrong(int times) {
    for (int i = 0; i < times; i++) {
      guard.requirePhoneOpen(EVENT, PHONE);
      guard.failed(EVENT, PHONE, "10.0.0.1");
    }
  }

  private void failFive() {
    wrong(5);
    assertThatThrownBy(() -> guard.requirePhoneOpen(EVENT, PHONE))
        .isInstanceOfSatisfying(
            SceneException.class,
            e -> assertThat(e.code()).isEqualTo(ErrorCode.PARTICIPANT_LOGIN_LOCKED));
  }

  private Duration lockLeft() {
    return lockout.lockedFor(key()).orElseThrow();
  }

  private Duration lockLeftOrZero() {
    return lockout.lockedFor(key()).orElse(Duration.ZERO);
  }

  private static String key() {
    return "participant-phone:" + EVENT + ":" + PHONE;
  }

  /** The defaults as the server binds them, whatever the constructor takes. */
  private static ParticipantProperties defaults() {
    return new Binder(new MapConfigurationPropertySource(Map.of()))
        .bindOrCreate("scene.participant", ParticipantProperties.class);
  }

  static final class MutableClock extends Clock {
    private Instant now;

    MutableClock(Instant now) {
      this.now = now;
    }

    void advance(Duration duration) {
      now = now.plus(duration);
    }

    @Override
    public ZoneId getZone() {
      return ZoneOffset.UTC;
    }

    @Override
    public Clock withZone(ZoneId zone) {
      return this;
    }

    @Override
    public Instant instant() {
      return now;
    }
  }
}
