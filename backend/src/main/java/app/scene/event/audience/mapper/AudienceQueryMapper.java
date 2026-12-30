package app.scene.event.audience.mapper;

import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface AudienceQueryMapper {

  boolean isActive(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("participantId") UUID participantId);

  List<UUID> findActiveIds(@Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId);

  /** Active, owing more than 0 and not confirmed as paid; none with 회비 off or no amount set. */
  List<UUID> findUnpaidIds(@Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId);
}
