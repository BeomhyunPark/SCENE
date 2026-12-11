package app.scene.event.participant;

import java.time.Duration;
import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Participant sign-in limits (DEC-078). Provisional numbers. The per-phone lock is the guard
 * against guessing; the address limits are loose abuse caps that 200 people behind one Wi-Fi
 * address do not reach. Every {@code lockFailures}-th failure a phone keeps locks it one stage
 * higher; stage n lasts {@code lockDurations[n-1]} (5m, 30m, 24h, 72h, 7d; the last repeats). The
 * phone keeps its failures and stage until {@code lockEscalationWindow} (14 days) passes with no
 * failure and no lock (#1021). More than {@code ipFailureLimit} failures from one address inside
 * {@code ipFailureWindow} answer 429. More than {@code submitIpLimit} public submits from one
 * address inside {@code submitIpWindow} answer 429, and so do submits from an address that already
 * got {@code alreadyAppliedIpLimit} "already applied" (409) answers inside {@code submitIpWindow}
 * (#1033). Sessions end {@code sessionDaysAfterEnd} days after the day after the event's end date,
 * at midnight in {@code zone}. The cookie lives as long; for an event with no end date it lives
 * {@code cookieMaxAgeWithoutEnd} (the server still decides). {@code pollAfterSeconds} is the
 * participant screen's refresh interval sent in {@code GET /participant/updates} (DEC-080 §4,
 * default 25 so ±20% stays within 30 s, kept within 10–300 so a typo in {@code .env} cannot stop
 * the server during the deploy freeze).
 */
@ConfigurationProperties("scene.participant")
public record ParticipantProperties(
    Integer lockFailures,
    List<Duration> lockDurations,
    Duration lockEscalationWindow,
    Integer ipFailureLimit,
    Duration ipFailureWindow,
    Integer submitIpLimit,
    Duration submitIpWindow,
    Integer alreadyAppliedIpLimit,
    Integer sessionDaysAfterEnd,
    String zone,
    Integer bcryptStrength,
    Duration cookieMaxAgeWithoutEnd,
    Integer pollAfterSeconds) {

  /** Bounds of {@code pollAfterSeconds} (DEC-080 §4). A value outside is pulled inside. */
  public static final int POLL_MIN = 10;

  public static final int POLL_MAX = 300;

  public ParticipantProperties {
    lockFailures = lockFailures == null ? 5 : lockFailures;
    lockDurations =
        lockDurations == null || lockDurations.isEmpty()
            ? List.of(
                Duration.ofMinutes(5),
                Duration.ofMinutes(30),
                Duration.ofHours(24),
                Duration.ofHours(72),
                Duration.ofDays(7))
            : List.copyOf(lockDurations);
    lockEscalationWindow =
        lockEscalationWindow == null ? Duration.ofDays(14) : lockEscalationWindow;
    ipFailureLimit = ipFailureLimit == null ? 300 : ipFailureLimit;
    ipFailureWindow = ipFailureWindow == null ? Duration.ofMinutes(10) : ipFailureWindow;
    submitIpLimit = submitIpLimit == null ? 1000 : submitIpLimit;
    submitIpWindow = submitIpWindow == null ? Duration.ofMinutes(10) : submitIpWindow;
    alreadyAppliedIpLimit = alreadyAppliedIpLimit == null ? 30 : alreadyAppliedIpLimit;
    sessionDaysAfterEnd = sessionDaysAfterEnd == null ? 7 : sessionDaysAfterEnd;
    zone = zone == null || zone.isBlank() ? "Asia/Seoul" : zone;
    bcryptStrength = bcryptStrength == null ? 10 : bcryptStrength;
    cookieMaxAgeWithoutEnd =
        cookieMaxAgeWithoutEnd == null ? Duration.ofDays(180) : cookieMaxAgeWithoutEnd;
    pollAfterSeconds =
        pollAfterSeconds == null ? 25 : Math.max(POLL_MIN, Math.min(POLL_MAX, pollAfterSeconds));
  }
}
