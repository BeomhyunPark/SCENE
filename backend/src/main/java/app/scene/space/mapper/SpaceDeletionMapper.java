package app.scene.space.mapper;

import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface SpaceDeletionMapper {

  /** Same lock as invitation create, resend and accept, so no one joins while the space goes. */
  Integer lockSpace(@Param("spaceId") UUID spaceId);

  int countOtherActive(@Param("spaceId") UUID spaceId, @Param("userId") UUID userId);

  /** {@code table} comes only from {@code SpaceDeletion.TABLES}. */
  int deleteRows(@Param("table") String table, @Param("spaceId") UUID spaceId);

  int deleteSpace(@Param("spaceId") UUID spaceId);
}
