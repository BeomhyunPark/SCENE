package app.scene.event.ask.mapper;

import app.scene.event.ask.AskTurnRow;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

/** {@code event_ask_turns}. Every statement is bound to one operator: nobody reads another's. */
@Mapper
public interface AskTurnMapper {

  /** Oldest first. */
  List<AskTurnRow> findAll(
      @Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId, @Param("userId") UUID userId);

  int insert(
      @Param("id") UUID id,
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("userId") UUID userId,
      @Param("text") String text,
      @Param("answer") String answer,
      @Param("readAs") String readAs,
      @Param("readAreas") String readAreas,
      @Param("teamId") UUID teamId,
      @Param("participantIds") Collection<UUID> participantIds,
      @Param("at") Instant at);

  /** Drops all but the newest {@code keep}. */
  int trim(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("userId") UUID userId,
      @Param("keep") int keep);

  /** {@code participantIds} join the turn's own. */
  int updateOutcome(
      @Param("id") UUID id,
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("userId") UUID userId,
      @Param("outcome") String outcome,
      @Param("participantIds") Collection<UUID> participantIds);

  int deleteAll(
      @Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId, @Param("userId") UUID userId);
}
