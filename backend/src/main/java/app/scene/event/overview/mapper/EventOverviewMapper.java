package app.scene.event.overview.mapper;

import app.scene.event.overview.EventOverview;
import java.time.Instant;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface EventOverviewMapper {

  EventOverview find(@Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId);

  void upsert(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("purpose") String purpose,
      @Param("audience") String audience,
      @Param("budgetWon") Long budgetWon,
      @Param("updatedBy") UUID updatedBy,
      @Param("updatedAt") Instant updatedAt);
}
