package app.scene.space;

import app.scene.common.mybatis.AuthorityStatuses;
import app.scene.common.mybatis.PageParam;
import app.scene.common.web.PageRequest;
import app.scene.space.mapper.EventUserMapper;
import app.scene.space.mapper.EventUserQueryMapper;
import app.scene.space.param.AuthorityQuery;
import app.scene.space.param.EventOperatorKey;
import app.scene.space.param.EventOperatorListQuery;
import app.scene.space.param.EventOperatorRoleUpdate;
import app.scene.space.param.EventScope;
import app.scene.space.param.OperatedEventQuery;
import app.scene.space.param.OperatorAuthorityQuery;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

@Component
public class EventUserRepository {

  private static final String OWNER = "OWNER";
  private static final String HANDOVER = "HANDOVER";
  private static final List<String> OPEN_TASKS = List.of("TODO", "DOING");

  private final EventUserMapper users;
  private final EventUserQueryMapper queries;

  public EventUserRepository(EventUserMapper users, EventUserQueryMapper queries) {
    this.users = users;
    this.queries = queries;
  }

  public Optional<String> findRole(UUID spaceId, UUID eventId, UUID userId) {
    return Optional.ofNullable(queries.findRole(key(spaceId, eventId, userId)));
  }

  public Optional<String> findRoleForUpdate(UUID spaceId, UUID eventId, UUID userId) {
    return Optional.ofNullable(queries.findRoleForUpdate(key(spaceId, eventId, userId)));
  }

  public Optional<UUID> findForUpdate(UUID spaceId, UUID eventId, UUID userId) {
    return Optional.ofNullable(queries.findForUpdate(key(spaceId, eventId, userId)));
  }

  public List<OperatedEvent> findOperated(UUID spaceId, UUID userId) {
    return queries.findOperated(
        OperatedEventQuery.of(
            spaceId, userId, OWNER, HANDOVER, OPEN_TASKS, AuthorityStatuses.ENDED));
  }

  public Optional<ListedEventOperator> findOperator(UUID spaceId, UUID eventId, UUID userId) {
    return Optional.ofNullable(queries.findOperator(key(spaceId, eventId, userId)));
  }

  public long countOperators(UUID spaceId, UUID eventId) {
    return queries.countOperators(EventScope.of(spaceId, eventId));
  }

  public List<ListedEventOperator> findOperators(
      UUID spaceId, UUID eventId, PageRequest request, String orderByClause) {
    return findOperators(spaceId, eventId, null, request, orderByClause);
  }

  /** 팀 (#1273): with a {@code teamId}, only that team's STAFF; null is every operator. */
  public List<ListedEventOperator> findOperators(
      UUID spaceId, UUID eventId, UUID teamId, PageRequest request, String orderByClause) {
    long offset = request.offset();
    if (offset > Integer.MAX_VALUE) {
      throw new IllegalArgumentException("page offset does not fit an int");
    }
    return queries.findOperators(
        EventOperatorListQuery.ofTeam(
            spaceId, eventId, PageParam.of((int) offset, request.size(), orderByClause), teamId));
  }

  public long countTeamOperators(UUID spaceId, UUID eventId, UUID teamId) {
    return queries.countTeamOperators(spaceId, eventId, teamId);
  }

  /**
   * Every operator of the event with their role, ended handover and stored override of {@code
   * permission}, in one statement (DEC-080 §7.2 recipients). Order is by user id.
   */
  public List<OperatorAuthority> findAuthorities(UUID spaceId, UUID eventId, String permission) {
    return queries.findAuthorities(
        OperatorAuthorityQuery.of(spaceId, eventId, permission, AuthorityStatuses.ENDED));
  }

  public boolean existsAuthorityEnded(UUID spaceId, UUID eventId, UUID userId) {
    return queries.existsAuthorityEnded(
        AuthorityQuery.of(spaceId, eventId, userId, AuthorityStatuses.ENDED));
  }

  @Transactional
  public int updateRole(UUID spaceId, UUID eventId, UUID userId, String role) {
    return users.updateRole(EventOperatorRoleUpdate.of(spaceId, eventId, userId, role));
  }

  @Transactional
  public int save(UUID spaceId, UUID eventId, UUID userId, String role) {
    return users.save(EventOperatorRoleUpdate.of(spaceId, eventId, userId, role));
  }

  @Transactional
  public int updateOwner(UUID spaceId, UUID eventId, UUID userId) {
    return users.updateRole(EventOperatorRoleUpdate.of(spaceId, eventId, userId, OWNER));
  }

  @Transactional
  public int saveOwner(UUID spaceId, UUID eventId, UUID userId) {
    return users.save(EventOperatorRoleUpdate.of(spaceId, eventId, userId, OWNER));
  }

  @Transactional
  public int delete(UUID spaceId, UUID eventId, UUID userId) {
    users.deleteAskTurns(spaceId, eventId, userId);
    return users.delete(key(spaceId, eventId, userId));
  }

  /** What the person asked the AI about any event of the space (DEC-193). */
  @Transactional
  public void deleteAskTurns(UUID spaceId, UUID userId) {
    users.deleteAskTurns(spaceId, null, userId);
  }

  private static EventOperatorKey key(UUID spaceId, UUID eventId, UUID userId) {
    return EventOperatorKey.of(spaceId, eventId, userId);
  }
}
