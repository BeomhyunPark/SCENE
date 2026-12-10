package app.scene.event.participant;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.ratelimit.FailureLockout;
import app.scene.common.ratelimit.InMemoryRateLimiter;
import java.time.Duration;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/**
 * Brute-force limits for the six-digit number (DEC-078 §2, #399, #401). A phone is locked after
 * consecutive failures whether or not it has an application, so the lock does not tell anyone that
 * a phone applied. Address limits count failures only for sign-in, so many people behind one
 * retreat Wi-Fi address are not blocked by their successes, and count every public submit. The
 * phone lock escalates (5m, 30m, 24h inside 24 hours) so one phone gets about fifteen guesses a
 * day. A phone reaching the last stage and an address over its limit log one warning with the event
 * id and counts only: no phone, name, number or address.
 */
@Component
public class ParticipantGuard {

  private static final Logger log = LoggerFactory.getLogger(ParticipantGuard.class);

  private final FailureLockout lockout;
  private final InMemoryRateLimiter limiter;
  private final ParticipantProperties properties;

  public ParticipantGuard(
      FailureLockout lockout, InMemoryRateLimiter limiter, ParticipantProperties properties) {
    this.lockout = lockout;
    this.limiter = limiter;
    this.properties = properties;
  }

  /** 429 when the address already failed too often. Records nothing. */
  public void requireAddressOpen(UUID eventId, String address) {
    int failures = limiter.count(addressKey(address), properties.ipFailureWindow());
    if (failures >= properties.ipFailureLimit()) {
      log.warn(
          "participant sign-in address over limit event={} failures={} window={}",
          eventId,
          failures,
          properties.ipFailureWindow());
      throw new SceneException(ErrorCode.RATE_LIMITED);
    }
  }

  /** 429 {@code PARTICIPANT_LOGIN_LOCKED} while the phone is locked. */
  public void requirePhoneOpen(UUID eventId, String phoneKey) {
    Optional<Duration> left = lockout.lockedFor(phoneLockKey(eventId, phoneKey));
    if (left.isPresent()) {
      throw locked(left.get());
    }
  }

  /** Records one failed number for the phone and the address. */
  public void failed(UUID eventId, String phoneKey, String address) {
    int stage =
        lockout.fail(
            phoneLockKey(eventId, phoneKey),
            properties.lockFailures(),
            properties.lockDurations(),
            properties.lockEscalationWindow());
    if (stage >= properties.lockDurations().size()) {
      log.warn(
          "participant phone locked at the last stage event={} stage={} lock={}",
          eventId,
          stage,
          properties.lockDurations().get(properties.lockDurations().size() - 1));
    }
    limiter.acquire(addressKey(address), properties.ipFailureWindow());
  }

  public void succeeded(UUID eventId, String phoneKey) {
    lockout.reset(phoneLockKey(eventId, phoneKey));
  }

  /**
   * Records one "already applied" (409) answer for the address (#1033). Those answers are what
   * tells a stranger that a phone applied, so they get a lower limit than submits as a whole.
   */
  public void alreadyApplied(String address) {
    limiter.acquire(alreadyAppliedKey(address), properties.submitIpWindow());
  }

  /**
   * Records one public submit and answers 429 past the address limit (#401), or when the address
   * already got too many "already applied" answers (#1033). Normal submits are not counted by the
   * second limit, so many people behind one Wi-Fi address can still apply.
   */
  public void submitted(UUID eventId, String address) {
    int already = limiter.count(alreadyAppliedKey(address), properties.submitIpWindow());
    if (already >= properties.alreadyAppliedIpLimit()) {
      log.warn(
          "public submit address over already-applied limit event={} answers={} window={}",
          eventId,
          already,
          properties.submitIpWindow());
      throw new SceneException(ErrorCode.RATE_LIMITED);
    }
    int hits =
        limiter.acquire("participant-submit-ip:" + normalize(address), properties.submitIpWindow());
    if (hits > properties.submitIpLimit()) {
      log.warn(
          "public submit address over limit event={} submits={} window={}",
          eventId,
          hits,
          properties.submitIpWindow());
      throw new SceneException(ErrorCode.RATE_LIMITED);
    }
  }

  /**
   * Records one Kakao start and answers false past the address limit (DEC-121 §6). Uses the public
   * submit numbers: one start per person, like one submit.
   */
  public boolean kakaoStarted(UUID eventId, String address) {
    int hits =
        limiter.acquire("participant-kakao-ip:" + normalize(address), properties.submitIpWindow());
    if (hits > properties.submitIpLimit()) {
      log.warn(
          "kakao start address over limit event={} starts={} window={}",
          eventId,
          hits,
          properties.submitIpWindow());
      return false;
    }
    return true;
  }

  private static SceneException locked(Duration left) {
    long seconds = Math.max(1, (left.toMillis() + 999) / 1000);
    return new SceneException(
        ErrorCode.PARTICIPANT_LOGIN_LOCKED, Map.of("retryAfterSeconds", seconds));
  }

  private static String phoneLockKey(UUID eventId, String phoneKey) {
    return "participant-phone:" + eventId + ":" + phoneKey;
  }

  private static String alreadyAppliedKey(String address) {
    return "participant-applied-ip:" + normalize(address);
  }

  private static String addressKey(String address) {
    return "participant-login-ip:" + normalize(address);
  }

  private static String normalize(String address) {
    return address == null || address.isBlank() ? "unknown" : address;
  }
}
