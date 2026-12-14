package app.scene.event.retrospective.mapper;

import app.scene.event.retrospective.PastRetrospective;
import app.scene.event.retrospective.RetrospectiveRow;
import app.scene.event.retrospective.param.RetrospectiveKey;
import app.scene.event.retrospective.param.RetrospectiveWrite;
import java.util.List;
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
  PastRetrospective findLatestOfType(
      @Param("spaceId") UUID spaceId,
      @Param("eventId") UUID eventId,
      @Param("eventType") String eventType);

  /**
   * Names that may appear in a retrospective of {@code eventId} (#1202): its participants and every
   * member of the space, current or past.
   */
  List<String> findNamesAround(@Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId);

  int insertFirst(RetrospectiveWrite write);

  int updateVersion(RetrospectiveWrite write);
}
