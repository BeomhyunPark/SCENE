package app.scene.event.notice.polish.mapper;

import java.time.LocalDate;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface AiDailyCallMapper {

  /** Adds one call unless the count is already {@code limit}. Returns 1 when taken, 0 when full. */
  int take(
      @Param("feature") String feature,
      @Param("scope") String scope,
      @Param("scopeId") UUID scopeId,
      @Param("day") LocalDate day,
      @Param("limit") int limit);
}
