package app.scene.event.design.ai.mapper;

import app.scene.event.design.ai.DesignDraftRow;
import app.scene.event.sharecard.PosterImage;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface DesignDraftMapper {

  /** Newest first; drafts made together keep their order. */
  List<DesignDraftRow> list(@Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId);

  DesignDraftRow find(
      @Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId, @Param("id") UUID id);

  PosterImage portrait(
      @Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId, @Param("id") UUID id);

  PosterImage landscape(
      @Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId, @Param("id") UUID id);

  PosterImage banner(
      @Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId, @Param("id") UUID id);

  PosterImage sign(
      @Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId, @Param("id") UUID id);

  PosterImage cover(
      @Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId, @Param("id") UUID id);

  int insert(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("draft") DesignDraftRow draft,
      @Param("actorUserId") UUID actorUserId);

  /** The pictures of {@code from} on the new draft {@code id}: only its letters change. */
  int copyPictures(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("from") UUID from,
      @Param("id") UUID id);

  /** Takes the draft for one step. 0 when another step is at work on it since {@code stale}. */
  int claim(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("id") UUID id,
      @Param("at") Instant at,
      @Param("stale") Instant stale);

  int release(@Param("id") UUID id);

  int savePortrait(@Param("id") UUID id, @Param("picture") byte[] picture);

  int saveLandscape(@Param("id") UUID id, @Param("picture") byte[] picture);

  int saveBanner(@Param("id") UUID id, @Param("picture") byte[] picture);

  int saveSign(@Param("id") UUID id, @Param("picture") byte[] picture);

  int saveCover(@Param("id") UUID id, @Param("picture") byte[] picture);

  /** {@code tries} is what the count becomes. */
  int saveLetters(
      @Param("id") UUID id, @Param("letters") String letters, @Param("tries") int tries);

  int saveWideLetters(
      @Param("id") UUID id, @Param("letters") String letters, @Param("tries") int tries);

  int choose(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("id") UUID id,
      @Param("at") Instant at);

  /** Deletes all but the newest {@code keep} and the one in use. */
  int trim(@Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId, @Param("keep") int keep);
}
