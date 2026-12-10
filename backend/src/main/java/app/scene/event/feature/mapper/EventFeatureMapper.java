package app.scene.event.feature.mapper;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface EventFeatureMapper {

  List<String> findKeys(@Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId);

  int insert(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("feature") String feature,
      @Param("enabledBy") UUID enabledBy,
      @Param("enabledAt") Instant enabledAt);

  int delete(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("feature") String feature);

  int copy(
      @Param("spaceId") UUID spaceId,
      @Param("sourceEventId") UUID sourceEventId,
      @Param("eventId") UUID eventId,
      @Param("enabledBy") UUID enabledBy,
      @Param("enabledAt") Instant enabledAt);
}
