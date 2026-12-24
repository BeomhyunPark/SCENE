package app.scene.watch;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/**
 * Every organization with its events (#1390), who stopped before making one, and what went wrong
 * (#1392). Names of organizations and events, and counts. A person's name is always masked ({@link
 * NameMask}); an email, a participant, a contact or an answer is never sent.
 */
public record WatchView(
    List<Space> spaces,
    List<Newcomer> newcomers,
    List<AiUse> ai,
    List<FeatureUse> features,
    List<Failure> errors) {

  /** Signed in with Google and belongs nowhere yet. */
  public record Newcomer(String name, Instant signedUpAt, Instant lastActiveAt) {}

  /** This month's (Asia/Seoul) answered calls of one AI feature, most expensive first. */
  public record AiUse(String feature, long calls, BigDecimal costUsd) {}

  /** {@code events} counts live events where a person turned the feature on. */
  public record FeatureUse(String feature, long events) {}

  /** One failure of the last days, see {@code app_errors}. Newest first. */
  public record Failure(
      UUID errorId,
      UUID spaceId,
      String spaceName,
      String eventName,
      String method,
      String route,
      String error,
      String place,
      int times,
      Instant lastAt) {}

  /**
   * {@code ownerNames} are the active OWNERs, masked. {@code lastActiveAt} is when an active member
   * last used the app, or null. {@code aiCalls} and {@code aiCostUsd} are this month's
   * (Asia/Seoul).
   */
  public record Space(
      UUID spaceId,
      String name,
      List<String> ownerNames,
      long memberCount,
      Instant lastActiveAt,
      long aiCalls,
      BigDecimal aiCostUsd,
      List<Event> events) {}

  /**
   * One event and how far it got. {@code formOpened} stays true after the form closes once someone
   * applied. {@code applications} counts applications that stand, not withdrawn ones.
   */
  public record Event(
      UUID eventId,
      String name,
      String lifecycleStatus,
      LocalDate startDate,
      LocalDate endDate,
      List<LocalDate> dates,
      boolean formMade,
      boolean formOpened,
      boolean applied,
      long applications,
      boolean schedulePublished) {}
}
