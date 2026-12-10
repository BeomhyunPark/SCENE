package app.scene.event.trash.mapper;

import app.scene.event.trash.TrashedEventRow;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface EventTrashMapper {

  /** The row whether or not it is in the trash, locked. */
  TrashedEventRow findForUpdate(@Param("eventId") UUID eventId);

  int trash(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("deletedBy") UUID deletedBy,
      @Param("deletedAt") Instant deletedAt);

  int restore(@Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId);

  List<TrashedEventRow> findTrashed(@Param("spaceId") UUID spaceId);

  List<TrashedEventRow> findDue(@Param("cutoff") Instant cutoff);

  /** {@code table} comes only from {@code EventPurge.TABLES}. */
  int deleteEventRows(
      @Param("table") String table, @Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId);

  int deleteEvent(@Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId);
}
