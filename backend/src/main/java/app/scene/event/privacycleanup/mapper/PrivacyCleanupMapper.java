package app.scene.event.privacycleanup.mapper;

import app.scene.event.privacycleanup.PrivacyCleanupCounts;
import app.scene.event.privacycleanup.PrivacyCleanupRow;
import java.time.Instant;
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
}
