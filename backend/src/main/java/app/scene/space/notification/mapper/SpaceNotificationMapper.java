package app.scene.space.notification.mapper;

import app.scene.space.notification.SpaceNotificationRow;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface SpaceNotificationMapper {

  /** One row for each active OWNER of the space except {@code exceptUserId}. Returns rows made. */
  int insertForOwners(
      @Param("spaceId") UUID spaceId,
      @Param("exceptUserId") UUID exceptUserId,
      @Param("kind") String kind,
      @Param("targetType") String targetType,
      @Param("targetId") UUID targetId,
      @Param("title") String title,
      @Param("body") String body,
      @Param("at") Instant at);

  List<SpaceNotificationRow> findPage(
      @Param("spaceId") UUID spaceId,
      @Param("userId") UUID userId,
      @Param("before") Long before,
      @Param("limit") int limit);

  /** Unread rows counted up to {@code cap}. */
  int countUnread(
      @Param("spaceId") UUID spaceId, @Param("userId") UUID userId, @Param("cap") int cap);

  int markRead(
      @Param("spaceId") UUID spaceId,
      @Param("userId") UUID userId,
      @Param("ids") List<UUID> ids,
      @Param("upToSeq") Long upToSeq,
      @Param("at") Instant at);

  String findDisplayName(@Param("userId") UUID userId);
}
