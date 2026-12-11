package app.scene.event.trash.mapper;

import app.scene.event.trash.TrashedEventRow;
import app.scene.space.SpaceEvents.ActiveEvent;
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

  /** Locks every event row of the space, trashed ones included. */
  List<UUID> lockSpaceEvents(@Param("spaceId") UUID spaceId);

  /** Running events of a space, in name order. */
  List<ActiveEvent> findActiveInSpace(@Param("spaceId") UUID spaceId);

  /** {@code table} comes only from {@code EventPurge.TABLES}. Every event of the space. */
  int deleteSpaceRows(@Param("table") String table, @Param("spaceId") UUID spaceId);

  int deleteSpaceEvents(@Param("spaceId") UUID spaceId);
}
