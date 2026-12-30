package app.scene.event.headcount.mapper;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

/**
 * {@code ride_leads} and {@code headcount_marks}. A round is the marks of one target; it is over
 * when its newest mark is older than {@code since}.
 */
@Mapper
public interface HeadcountMapper {

  /** A mark of a round that is not over. */
  record Mark(UUID targetId, UUID participantId) {}

  /** Marks of the targets' current rounds. {@code targetIds} is never empty. */
  List<Mark> findMarks(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("target") String target,
      @Param("targetIds") List<UUID> targetIds,
      @Param("since") Instant since);

  /** Deletes the target's marks when its round is over. */
  int deleteFinishedRound(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("target") String target,
      @Param("targetId") UUID targetId,
      @Param("since") Instant since);

  int upsertMark(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("target") String target,
      @Param("targetId") UUID targetId,
      @Param("participantId") UUID participantId,
      @Param("at") Instant at);

  /** Deletes the marks of these people in the target. {@code participantIds} is never empty. */
  int deleteMarks(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("target") String target,
      @Param("targetId") UUID targetId,
      @Param("participantIds") List<UUID> participantIds);

  /** The vehicles whose 담당 is this participant. */
  List<UUID> findLedRides(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("participantId") UUID participantId);

  int upsertLead(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("rideId") UUID rideId,
      @Param("participantId") UUID participantId,
      @Param("actorUserId") UUID actorUserId,
      @Param("at") Instant at);

  int deleteLead(
      @Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId, @Param("rideId") UUID rideId);
}
