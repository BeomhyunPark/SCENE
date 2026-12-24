package app.scene.watch;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/**
 * Every organization with its events (#1390). Names of organizations, events and organization
 * owners, and counts. No participant, contact or answer is ever read for it.
 */
public record WatchView(List<Space> spaces) {

  /**
   * {@code ownerNames} are the active OWNERs. {@code lastActiveAt} is when an active member last
   * used the app, or null. {@code aiCalls} and {@code aiCostUsd} are this month's (Asia/Seoul).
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
