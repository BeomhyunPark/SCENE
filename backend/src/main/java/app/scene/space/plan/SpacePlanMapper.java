package app.scene.space.plan;

import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface SpacePlanMapper {

  /** Events of the space in progress: {@code DRAFT} or {@code ACTIVE}. */
  long countActiveEvents(@Param("spaceId") UUID spaceId);
}
