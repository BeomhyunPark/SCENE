package app.scene.event.group.separation;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface GroupSeparationMapper {

  /** Pairs whose two people both have a SUBMITTED application, oldest first. */
  List<SeparationRow> findPairs(@Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId);

  /** How many of {@code ids} are participants of the event with a SUBMITTED application. */
  int countActive(
      @Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId, @Param("ids") List<UUID> ids);

  int insert(
      @Param("id") UUID id,
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("participantA") UUID participantA,
      @Param("participantB") UUID participantB,
      @Param("at") Instant at);

  int delete(@Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId, @Param("id") UUID id);

  int deleteFor(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("participantId") UUID participantId);
}
