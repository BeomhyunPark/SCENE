package app.scene.event.sharecard.mapper;

import app.scene.event.sharecard.PosterImage;
import java.time.Instant;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface PosterMapper {

  UUID findId(@Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId);

  PosterImage findPoster(@Param("id") UUID id);

  PosterImage findCard(@Param("id") UUID id);

  int upsert(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("id") UUID id,
      @Param("poster") byte[] poster,
      @Param("card") byte[] card,
      @Param("actorUserId") UUID actorUserId,
      @Param("at") Instant at);

  int delete(@Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId);
}
