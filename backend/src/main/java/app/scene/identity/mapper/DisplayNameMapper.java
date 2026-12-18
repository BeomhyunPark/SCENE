package app.scene.identity.mapper;

import app.scene.identity.OwnDisplayName;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

/** An operator's own display name per organization and per event. Null clears it. */
@Mapper
public interface DisplayNameMapper {

  OwnDisplayName findInSpace(@Param("spaceId") UUID spaceId, @Param("userId") UUID userId);

  OwnDisplayName findInEvent(@Param("eventId") UUID eventId, @Param("userId") UUID userId);

  int updateInSpace(
      @Param("spaceId") UUID spaceId, @Param("userId") UUID userId, @Param("name") String name);

  int updateInEvent(
      @Param("eventId") UUID eventId, @Param("userId") UUID userId, @Param("name") String name);
}
