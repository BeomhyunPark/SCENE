package app.scene.event.nametag.mapper;

import app.scene.event.nametag.NameTagTemplateRow;
import java.time.Instant;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface NameTagTemplateMapper {

  NameTagTemplateRow find(@Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId);

  int insertFirst(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("document") String document,
      @Param("updatedBy") UUID updatedBy,
      @Param("updatedAt") Instant updatedAt);

  int updateVersion(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("document") String document,
      @Param("expectedVersion") int expectedVersion,
      @Param("updatedBy") UUID updatedBy,
      @Param("updatedAt") Instant updatedAt);
}
