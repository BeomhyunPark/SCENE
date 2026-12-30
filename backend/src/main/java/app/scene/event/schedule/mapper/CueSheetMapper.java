package app.scene.event.schedule.mapper;

import app.scene.event.schedule.CueCountRow;
import app.scene.event.schedule.CueSheetRow;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

/** {@code schedule_cue_sheets} (DEC-177), scoped by space and event. */
@Mapper
public interface CueSheetMapper {

  CueSheetRow find(
      @Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId, @Param("itemId") UUID itemId);

  List<CueCountRow> counts(@Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId);

  /** Inserts version 1, or replaces the row's cues and raises its version. */
  int save(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("itemId") UUID itemId,
      @Param("cues") String cues,
      @Param("started") String started,
      @Param("actorUserId") UUID actorUserId,
      @Param("at") Instant at);

  int saveStarted(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("itemId") UUID itemId,
      @Param("started") String started);
}
