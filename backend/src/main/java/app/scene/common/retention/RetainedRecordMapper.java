package app.scene.common.retention;

import java.time.Instant;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
interface RetainedRecordMapper {

  void insert(
      @Param("id") UUID id,
      @Param("kind") String kind,
      @Param("source") String source,
      @Param("record") String record,
      @Param("retainedAt") Instant retainedAt,
      @Param("deleteAfter") Instant deleteAfter);

  int deleteDue(@Param("now") Instant now);
}
