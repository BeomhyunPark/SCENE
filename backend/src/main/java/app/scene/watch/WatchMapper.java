package app.scene.watch;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

/** Reads across every space. Only {@link WatchService} may use it. */
@Mapper
interface WatchMapper {

  record SpaceRow(UUID spaceId, String name, long memberCount, Instant lastActiveAt) {}

  record OwnerRow(UUID spaceId, String name) {}

  /** {@code eventDates} is {@code events.event_dates} joined with commas, or null. */
  record EventRow(
      UUID eventId,
      UUID spaceId,
      String name,
      String lifecycleStatus,
      LocalDate startDate,
      LocalDate endDate,
      String eventDates,
      boolean formMade,
      boolean formOpened,
      boolean applied,
      long applications,
      boolean schedulePublished) {}

  record AiRow(
      UUID spaceId,
      String feature,
      String model,
      long calls,
      long inputTokens,
      long outputTokens) {}

  record NewcomerRow(String name, Instant signedUpAt, Instant lastActiveAt) {}

  List<SpaceRow> findSpaces();

  List<OwnerRow> findOwners();

  List<EventRow> findEvents();

  /** Answered AI calls since {@code since}, per space, feature and model. */
  List<AiRow> findAiUsage(@Param("since") Instant since);

  /** Google accounts that never belonged to a space and operate no event. */
  List<NewcomerRow> findNewcomers();

  /** How many live events someone turned each feature on for. */
  List<WatchView.FeatureUse> findFeatureUse();

  List<WatchView.Failure> findErrors(@Param("since") Instant since);

  /** The space's latest steps, newest first. */
  List<WatchActivity.Step> findActivity(@Param("spaceId") UUID spaceId, @Param("limit") int limit);

  /** The account with this verified email. */
  List<UUID> findUserByEmail(@Param("email") String email);

  record AccountRow(UUID userId, String name, Instant signedUpAt, Instant lastActiveAt) {}

  /** The account signed in with this Google email (#1394). At most one. */
  List<AccountRow> findAccountsByEmail(@Param("email") String email);

  /** The space's name, locked against joins and deletes; null when it is gone. */
  String lockSpaceName(@Param("spaceId") UUID spaceId);
}
