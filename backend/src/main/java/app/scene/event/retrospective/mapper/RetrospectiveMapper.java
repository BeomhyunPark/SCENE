package app.scene.event.retrospective.mapper;

import app.scene.event.retrospective.RetrospectiveRow;
import app.scene.event.retrospective.param.RetrospectiveKey;
import app.scene.event.retrospective.param.RetrospectiveWrite;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface RetrospectiveMapper {

  RetrospectiveRow find(RetrospectiveKey key);

  /**
   * The retrospective of the space's latest finished event of {@code eventType}, other than {@code
   * eventId} and not in the trash (#1202); null when there is none.
   */
  String findLatestOfType(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("eventType") String eventType);

  int insertFirst(RetrospectiveWrite write);

  int updateVersion(RetrospectiveWrite write);
}
