package app.scene.space.mapper;

import app.scene.space.param.EventOperatorKey;
import app.scene.space.param.EventOperatorRoleUpdate;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface EventUserMapper {

  int updateRole(EventOperatorRoleUpdate update);

  int save(EventOperatorRoleUpdate insert);

  int delete(EventOperatorKey key);

  int deleteAskTurns(
      @Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId, @Param("userId") UUID userId);
}
