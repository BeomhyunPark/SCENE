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
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * #1021: someone who knows a participant's name, phone and birth year guesses the day through the
 * birth-date sign-in. With the default numbers the phone must not get about fifteen guesses every
 * day for the whole event, and the owner's own sign-in must not give the guesser a fresh start.
 */
class ParticipantGuardTest {

  private static final UUID EVENT = UUID.fromString("00000000-0000-0000-0000-000000001021");
  private static final String PHONE = "phone-key";
  private static final ParticipantProperties DEFAULTS =
      new ParticipantProperties(
          null, null, null, null, null, null, null, null, null, null, null, null);

  private final MutableClock clock = new MutableClock(Instant.parse("2026-12-15T00:00:00Z"));
  private final FailureLockout lockout = new FailureLockout(clock);
  private final ParticipantGuard guard =
      new ParticipantGuard(lockout, new InMemoryRateLimiter(clock), DEFAULTS);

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
    failFive();
    clock.advance(lockLeft());

    guard.succeeded(EVENT, PHONE);

    failFive();
    assertThat(lockLeft()).isGreaterThanOrEqualTo(Duration.ofHours(24));
  }

  @Test
  void fewGuessesFitBetweenApplicationsOpeningAndTheRetreatEnding() {
    // Mid-December to the end of a January retreat: about six weeks, out of 365 candidate days.
    int guesses = guessFor(Duration.ofDays(45), false);
    assertThat(guesses).isLessThanOrEqualTo(60);
  }

  @Test
  void theOwnerSigningInEveryDayDoesNotHelpTheGuesser() {
    int guesses = guessFor(Duration.ofDays(45), true);
    assertThat(guesses).isLessThanOrEqualTo(60);
  }

  @Test
  void aParticipantWhoMistypesNowAndThenIsNotKeptOut() {
    // Five wrong dates, a five-minute wait, then the right one; the same again the next day.
    failFive();
    assertThat(lockLeft()).isEqualTo(Duration.ofMinutes(5));
    clock.advance(lockLeft());
    guard.requirePhoneOpen(EVENT, PHONE);
    guard.succeeded(EVENT, PHONE);

    clock.advance(Duration.ofDays(2));
    failFive();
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

  /** Guesses as fast as the lock allows; optionally the owner signs in once a day. */
  private int guessFor(Duration span, boolean ownerSignsInDaily) {
    int guesses = 0;
    Instant end = clock.instant().plus(span);
    Instant nextOwnerSignIn = clock.instant().plus(Duration.ofHours(12));
    while (clock.instant().isBefore(end)) {
      if (ownerSignsInDaily && !clock.instant().isBefore(nextOwnerSignIn)) {
        if (lockout.lockedFor(key()).isEmpty()) {
          guard.succeeded(EVENT, PHONE);
        }
        nextOwnerSignIn = nextOwnerSignIn.plus(Duration.ofDays(1));
      }
      Duration left = lockLeftOrZero();
      if (!left.isZero()) {
        Duration step = left;
        if (ownerSignsInDaily && clock.instant().plus(left).isAfter(nextOwnerSignIn)) {
          step = Duration.between(clock.instant(), nextOwnerSignIn);
        }
        clock.advance(step.isZero() ? Duration.ofSeconds(1) : step);
        continue;
      }
      guard.failed(EVENT, PHONE, "10.0.0." + (guesses % 200));
      guesses++;
    }
    return guesses;
  }

  private void failFive() {
    for (int i = 0; i < 5; i++) {
      guard.requirePhoneOpen(EVENT, PHONE);
      guard.failed(EVENT, PHONE, "10.0.0.1");
    }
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
