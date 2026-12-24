package app.scene.identity.access;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
interface PersonalDataLogMapper {

  void save(
      @Param("id") UUID id,
      @Param("actorUserId") UUID actorUserId,
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("action") String action,
      @Param("route") String route,
      @Param("status") int status,
      @Param("subjectIds") List<UUID> subjectIds,
      @Param("subjectCount") int subjectCount,
      @Param("purpose") String purpose,
      @Param("ip") String ip,
      @Param("userAgent") String userAgent,
      @Param("at") Instant at);

  /** Rows whose two years are over. The database refuses younger ones. */
  int deleteBefore(@Param("before") Instant before);
}
