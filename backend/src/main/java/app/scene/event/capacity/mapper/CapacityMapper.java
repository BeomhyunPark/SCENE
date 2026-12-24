package app.scene.event.capacity.mapper;

import app.scene.event.capacity.CapacityRow;
import app.scene.event.capacity.WaitingRow;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface CapacityMapper {

  CapacityRow find(@Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId);

  /** Locks the row; the one place that orders seat counting. Null when the event has no seats. */
  Integer lock(@Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId);

  int upsert(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("seats") int seats,
      @Param("method") String method,
      @Param("keepDraw") boolean keepDraw,
      @Param("version") int version,
      @Param("actorUserId") UUID actorUserId,
      @Param("at") Instant at);

  int delete(@Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId);

  int markDrawn(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("actorUserId") UUID actorUserId,
      @Param("at") Instant at);

  int countConfirmed(@Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId);

  /** Waiting people in line: ranked first by rank, then the unranked by when they applied. */
  List<WaitingRow> findWaiting(@Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId);

  long maxRank(@Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId);

  int setRank(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("participantId") UUID participantId,
      @Param("rank") Long rank);

  /** WAITING → SUBMITTED for the person's current row, and their rank cleared. Rows changed. */
  int seat(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("participantId") UUID participantId);

  int clearRank(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("participantId") UUID participantId);
}
