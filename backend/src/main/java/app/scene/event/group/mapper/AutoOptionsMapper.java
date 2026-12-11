package app.scene.event.group.mapper;

import app.scene.event.group.AutoOptions;
import java.time.Instant;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

/** {@code group_auto_options} (DEC-126): one row per event. */
@Mapper
public interface AutoOptionsMapper {

  AutoOptions find(@Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId);

  int upsert(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("options") AutoOptions options,
      @Param("at") Instant at);
}
