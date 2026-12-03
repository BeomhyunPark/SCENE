package app.scene.event.notification.push.mapper;

import app.scene.event.notification.push.PushSubscriptionRow;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface PushSubscriptionMapper {

  /**
   * Saves the browser's subscription for the session with {@code tokenHash}. The same endpoint (the
   * same browser) moves to this session and participant. Returns 0 when the session is gone.
   */
  int upsert(
      @Param("id") UUID id,
      @Param("tokenHash") String tokenHash,
      @Param("endpoint") String endpoint,
      @Param("p256dh") String p256dh,
      @Param("auth") String auth,
      @Param("now") Instant now);

  /** Keeps the participant's newest {@code keep} rows. */
  int trim(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("participantId") UUID participantId,
      @Param("keep") int keep);

  int deleteMine(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("participantId") UUID participantId,
      @Param("endpoint") String endpoint);

  List<PushSubscriptionRow> findForParticipants(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("participantIds") List<UUID> participantIds);

  String findEventName(@Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId);

  /** The push service said the subscription is gone (404, 410). */
  int deleteGone(@Param("id") UUID id, @Param("endpoint") String endpoint);
}
