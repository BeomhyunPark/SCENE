package app.scene.space.mapper;

import app.scene.space.ListedEventOperator;
import app.scene.space.OperatedEvent;
import app.scene.space.OperatorAuthority;
import app.scene.space.param.AuthorityQuery;
import app.scene.space.param.EventOperatorKey;
import app.scene.space.param.EventOperatorListQuery;
import app.scene.space.param.EventScope;
import app.scene.space.param.OperatedEventQuery;
import app.scene.space.param.OperatorAuthorityQuery;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface EventUserQueryMapper {

  String findRole(EventOperatorKey key);

  String findRoleForUpdate(EventOperatorKey key);

  UUID findForUpdate(EventOperatorKey key);

  List<OperatedEvent> findOperated(OperatedEventQuery query);

  boolean existsAuthorityEnded(AuthorityQuery query);

  ListedEventOperator findOperator(EventOperatorKey key);

  long countOperators(EventScope scope);

  long countTeamOperators(
      @Param("spaceId") UUID spaceId, @Param("eventId") UUID eventId, @Param("teamId") UUID teamId);

  List<ListedEventOperator> findOperators(EventOperatorListQuery query);

  List<OperatorAuthority> findAuthorities(OperatorAuthorityQuery query);
}
