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

  record AiRow(UUID spaceId, String model, long calls, long inputTokens, long outputTokens) {}

  List<SpaceRow> findSpaces();

  List<OwnerRow> findOwners();

  List<EventRow> findEvents();

  /** Answered AI calls since {@code since}, per space and model. */
  List<AiRow> findAiUsage(@Param("since") Instant since);
}
