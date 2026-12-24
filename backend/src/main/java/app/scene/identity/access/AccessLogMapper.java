package app.scene.identity.access;

import java.time.Instant;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
interface AccessLogMapper {

  void save(
      @Param("id") UUID id,
      @Param("userId") UUID userId,
      @Param("action") String action,
      @Param("reason") String reason,
      @Param("ip") String ip,
      @Param("userAgent") String userAgent,
      @Param("at") Instant at);

  /** Rows whose two years are over. The database refuses younger ones. */
  int deleteBefore(@Param("before") Instant before);
}
