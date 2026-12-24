package app.scene.event.privacycleanup.mapper;

import app.scene.event.privacycleanup.PrivacyCleanupCounts;
import app.scene.event.privacycleanup.PrivacyCleanupRow;
import app.scene.event.privacycleanup.PrivacyDueEvent;
import app.scene.event.privacycleanup.PrivacyRetention;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface PrivacyCleanupMapper {

  PrivacyCleanupCounts counts(@Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId);

  PrivacyCleanupRow latest(@Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId);

  /** {@code table} comes only from {@code PrivacyCleanupTables.CLEARED}. */
  int deleteEventRows(
      @Param("table") String table, @Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId);

  void insert(
      @Param("id") UUID id,
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("executedBy") UUID executedBy,
      @Param("executedAt") Instant executedAt,
      @Param("deleted") String deleted,
      @Param("kept") String kept);

  PrivacyRetention retention(@Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId);

  int updateRetention(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("months") int months,
      @Param("notBefore") LocalDate notBefore);

  /**
   * Live events that still hold participants and whose delete day is at most {@code aheadDays}
   * away in their own zone. With {@code unwarned} only those whose OWNERs were not told yet; with
   * {@code warnedBy} only those whose OWNERs were told at or before it.
   */
  List<PrivacyDueEvent> due(
      @Param("now") Instant now,
      @Param("aheadDays") int aheadDays,
      @Param("unwarned") boolean unwarned,
      @Param("warnedBy") Instant warnedBy);

  int markWarned(
      @Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId, @Param("at") Instant at);
}
