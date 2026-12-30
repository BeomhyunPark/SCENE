package app.scene.event.design.mapper;

import app.scene.event.design.EventDesignRow;
import java.time.Instant;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

/** {@code event_designs} (V105), scoped by space and event. */
@Mapper
public interface EventDesignMapper {

  EventDesignRow find(
      @Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId, @Param("kind") String kind);

  /** The stored version without the document, null before the first save. */
  Integer findVersion(
      @Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId, @Param("kind") String kind);

  int insertFirst(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("kind") String kind,
      @Param("document") String document,
      @Param("updatedBy") UUID updatedBy,
      @Param("updatedAt") Instant updatedAt);

  int updateVersion(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("kind") String kind,
      @Param("document") String document,
      @Param("expectedVersion") int expectedVersion,
      @Param("updatedBy") UUID updatedBy,
      @Param("updatedAt") Instant updatedAt);
}
