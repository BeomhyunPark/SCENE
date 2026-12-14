package app.scene.event.notification.mapper;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface OperatorNotificationMuteMapper {

  /** Topics the operator turned off in the event. */
  List<String> findTopics(
      @Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId, @Param("userId") UUID userId);

  /** Of {@code userIds}, those who turned {@code topic} off. One statement. */
  List<UUID> findMuted(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("topic") String topic,
      @Param("userIds") Collection<UUID> userIds);

  /** Turns the topic off; nothing when already off. */
  int insert(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("userId") UUID userId,
      @Param("topic") String topic,
      @Param("at") Instant at);

  int delete(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("userId") UUID userId,
      @Param("topic") String topic);
}
