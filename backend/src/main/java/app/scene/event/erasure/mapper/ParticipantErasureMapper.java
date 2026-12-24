package app.scene.event.erasure.mapper;

import app.scene.event.erasure.ParticipantErasure;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface ParticipantErasureMapper {

  record Location(UUID spaceId, UUID eventId) {}

  List<ParticipantErasure.Found> findByPhoneKeys(@Param("keys") List<String> keys);

  /** Locks the participant row; null when there is none. */
  Location lock(@Param("participantId") UUID participantId);

  /** Drops the roster sheet cells whose key starts with {@code prefix}. Returns 1 when it did. */
  int dropSheetCells(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("prefix") String prefix);

  /** {@code table} and {@code column} come only from {@code ParticipantErasure.STEPS}. */
  int delete(
      @Param("table") String table,
      @Param("column") String column,
      @Param("application") boolean application,
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("participantId") UUID participantId);
}
