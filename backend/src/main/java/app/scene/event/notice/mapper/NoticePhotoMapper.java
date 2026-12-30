package app.scene.event.notice.mapper;

import app.scene.event.notice.NoticePhoto;
import app.scene.event.notice.NoticePhotoIdRow;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface NoticePhotoMapper {

  /** Without the bytes, in the order they show. */
  List<NoticePhotoIdRow> findIds(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("noticeIds") Collection<UUID> noticeIds);

  NoticePhoto find(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("noticeId") UUID noticeId,
      @Param("id") UUID id);

  int insert(
      @Param("id") UUID id,
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("noticeId") UUID noticeId,
      @Param("position") int position,
      @Param("data") byte[] data,
      @Param("at") Instant at);

  int move(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("noticeId") UUID noticeId,
      @Param("id") UUID id,
      @Param("position") int position);

  int delete(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("noticeId") UUID noticeId,
      @Param("id") UUID id);
}
