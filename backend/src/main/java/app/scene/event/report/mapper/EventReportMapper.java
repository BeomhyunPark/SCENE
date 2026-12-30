package app.scene.event.report.mapper;

import app.scene.event.report.EventReport;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

/** Counts for 결과 보고서 (DEC-183). Numbers only, no people. */
@Mapper
public interface EventReportMapper {

  EventReport counts(@Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId);
}
