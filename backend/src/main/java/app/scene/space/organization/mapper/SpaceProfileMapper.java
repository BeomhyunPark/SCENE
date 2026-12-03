package app.scene.space.organization.mapper;

import app.scene.space.organization.SpaceProfile;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

/** Organization creation and its profile values (DEC-097). */
@Mapper
public interface SpaceProfileMapper {

  /** Serializes creation for one user until the transaction ends. */
  int lockCreator(@Param("userId") UUID userId);

  int insertSpace(
      @Param("id") UUID id,
      @Param("name") String name,
      @Param("region") String region,
      @Param("contactPhone") String contactPhone,
      @Param("leaderName") String leaderName);

  int insertOwner(@Param("spaceId") UUID spaceId, @Param("userId") UUID userId);

  SpaceProfile findForUpdate(@Param("spaceId") UUID spaceId);

  SpaceProfile find(@Param("spaceId") UUID spaceId);

  int update(
      @Param("id") UUID id,
      @Param("name") String name,
      @Param("region") String region,
      @Param("contactPhone") String contactPhone,
      @Param("leaderName") String leaderName);
}
