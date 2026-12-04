package app.scene.event.retrospective.draft.mapper;

import app.scene.event.retrospective.draft.DraftCounts;
import app.scene.event.retrospective.draft.DraftNoticeRow;
import app.scene.event.retrospective.draft.DraftPublicationRow;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

/** Reads for the retrospective draft (DEC-100 §2). Counts and fixed columns only, no names. */
@Mapper
public interface RetroDraftQueryMapper {

  DraftCounts counts(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("today") LocalDate today);

  /** Every schedule publication, oldest first: time, snapshot and changes as JSON text. */
  List<DraftPublicationRow> publications(
      @Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId);

  /** Notices that were ever published, by first publication, at most {@code limit}. */
  List<DraftNoticeRow> notices(
      @Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId, @Param("limit") int limit);
}
