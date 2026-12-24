package app.scene.event.retrospective.draft.mapper;

import app.scene.event.retrospective.draft.DraftCounts;
import app.scene.event.retrospective.draft.DraftNoticeRow;
import app.scene.event.retrospective.draft.DraftPublicationRow;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

/** Reads for the retrospective draft (DEC-101 §2). Counts and fixed columns only, no people. */
@Mapper
public interface RetroDraftQueryMapper {

  DraftCounts counts(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("today") LocalDate today,
      @Param("zone") String zone);

  /** Titles of the tasks {@code counts} calls late, earliest due first (DEC-163). */
  List<String> lateTasks(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("today") LocalDate today,
      @Param("zone") String zone,
      @Param("limit") int limit);

  /** Whether 개인정보 삭제 ran for the event: applications, check-ins and group members are gone. */
  boolean privacyCleaned(@Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId);

  /** Every schedule publication, oldest first: time, snapshot and changes as JSON text. */
  List<DraftPublicationRow> publications(
      @Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId);

  /** Notices that were ever published, by first publication, at most {@code limit}. */
  List<DraftNoticeRow> notices(
      @Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId, @Param("limit") int limit);
}
