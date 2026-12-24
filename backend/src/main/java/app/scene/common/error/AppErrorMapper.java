package app.scene.common.error;

import java.time.Instant;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
interface AppErrorMapper {

  /** Adds one to the row of this failure, or starts it. Unknown ids are stored as null. */
  void record(
      @Param("id") UUID id,
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("method") String method,
      @Param("route") String route,
      @Param("error") String error,
      @Param("place") String place,
      @Param("now") Instant now);

  int deleteBefore(@Param("before") Instant before);
}
