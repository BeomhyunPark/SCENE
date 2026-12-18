package app.scene.event.team;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.event.lifecycle.EventAccessGate;
import app.scene.event.lifecycle.EventLocation;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.lifecycle.EventRow;
import app.scene.event.permission.OperatorPermissionService;
import app.scene.event.team.mapper.TeamMapper;
import app.scene.space.EventUserRepository;
import app.scene.space.ListedEventOperator;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;

/**
 * 팀 (#1273). The event OWNER makes, renames and deletes teams and puts a STAFF in one. Every
 * operator reads the list: the 준비팀 every team with its progress, a team STAFF their own team only.
 */
@Service
public class TeamService {

  static final int NAME_MAX = 30;
  private static final String ARCHIVED = "ARCHIVED";

  private final EventAccessGate gate;
  private final EventRepository events;
  private final EventUserRepository eventUsers;
  private final OperatorPermissionService operators;
  private final TeamMapper teams;
  private final TeamScope scope;
  private final TeamPermissions teamPermissions;
  private final Clock clock;

  public TeamService(
      EventAccessGate gate,
      EventRepository events,
      EventUserRepository eventUsers,
      OperatorPermissionService operators,
      TeamMapper teams,
      TeamScope scope,
      TeamPermissions teamPermissions,
      Clock clock) {
    this.gate = gate;
    this.events = events;
    this.eventUsers = eventUsers;
    this.operators = operators;
    this.teams = teams;
    this.scope = scope;
    this.teamPermissions = teamPermissions;
    this.clock = clock;
  }

  /** The reader's team ({@code myTeamId}, null for the 준비팀) and the teams they may see. */
  @Transactional(readOnly = true)
  public TeamViews.Board list(UUID actorId, UUID eventId) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!gate.mayRead(opened) && !opened.membership().seesEveryEvent()) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    UUID spaceId = opened.location().spaceId();
    UUID mine = scope.memberTeam(spaceId, eventId, actorId);
    LocalDate today = LocalDate.now(clock.withZone(opened.location().zone()));
    List<TeamViews.Team> items = new ArrayList<>();
    for (TeamSummaryRow row : teams.summaries(spaceId, eventId, mine, today)) {
      items.add(TeamViews.Team.of(row));
    }
    return new TeamViews.Board(mine, items);
  }

  @Transactional
  public TeamViews.Team create(UUID actorId, UUID eventId, JsonNode body) {
    UUID spaceId = ownerOf(actorId, eventId);
    String name = requiredName(body);
    writable(spaceId, eventId);
    if (teams.existsName(eventId, name, null)) {
      throw new SceneException(ErrorCode.CONFLICT, Map.of("field", "name"));
    }
    UUID id = UUID.randomUUID();
    if (teams.insert(id, spaceId, eventId, name, actorId, clock.instant()) != 1) {
      throw new IllegalStateException("team was not saved");
    }
    return one(spaceId, eventId, id);
  }

  @Transactional
  public TeamViews.Team rename(UUID actorId, UUID eventId, UUID teamId, JsonNode body) {
    UUID spaceId = ownerOf(actorId, eventId);
    existing(spaceId, eventId, teamId);
    String name = requiredName(body);
    writable(spaceId, eventId);
    if (teams.existsName(eventId, name, teamId)) {
      throw new SceneException(ErrorCode.CONFLICT, Map.of("field", "name"));
    }
    teams.rename(spaceId, eventId, teamId, name);
    return one(spaceId, eventId, teamId);
  }

  /**
   * Refused while anyone is in the team, so nobody silently joins the 준비팀. Its pending invitations
   * are revoked and its tasks become 준비팀 tasks.
   */
  @Transactional
  public void delete(UUID actorId, UUID eventId, UUID teamId) {
    UUID spaceId = ownerOf(actorId, eventId);
    existing(spaceId, eventId, teamId);
    writable(spaceId, eventId);
    if (teams.countMembers(spaceId, eventId, teamId) > 0) {
      throw new SceneException(ErrorCode.CONFLICT, Map.of("field", "members"));
    }
    Instant now = clock.instant();
    teams.revokePendingInvitations(spaceId, eventId, teamId, now);
    teams.clearInvitations(spaceId, eventId, teamId);
    teams.releaseTasks(spaceId, eventId, teamId);
    if (teams.delete(spaceId, eventId, teamId) != 1) {
      throw new IllegalStateException("team was not deleted");
    }
  }

  /**
   * Puts an operator in a team ({@code teamId}), in 미배정 ({@code unassigned: true}), or in the 준비팀
   * with {@code role} (kept when left out). A team and 미배정 are a STAFF's, so a MANAGER moved there
   * becomes a STAFF; that role change is recorded as any other. The move itself is not.
   */
  @Transactional
  public ListedEventOperator moveOperator(
      UUID actorId, UUID eventId, UUID targetUserId, JsonNode body) {
    UUID spaceId = ownerOf(actorId, eventId);
    String role = eventUsers.findRoleForUpdate(spaceId, eventId, targetUserId).orElse(null);
    if (role == null) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    if ("OWNER".equals(role)) {
      throw Placement.invalid("userId");
    }
    Placement next = Placement.read(body, false);
    if (next.unassigned() && !scope.teamsOn(spaceId, eventId)) {
      throw Placement.invalid(Placement.UNASSIGNED_FIELD);
    }
    scope.requireTeam(spaceId, eventId, next.teamId());
    String nextRole = next.role() == null ? role : next.role();
    writable(spaceId, eventId);
    PlacementRow before = scope.placement(spaceId, eventId, targetUserId);
    if (!nextRole.equals(role)) {
      operators.changeRole(actorId, spaceId, eventId, targetUserId, nextRole);
    }
    boolean moved =
        before == null
            ? next.teamId() != null || next.unassigned()
            : before.unassigned() != next.unassigned()
                || !Objects.equals(before.teamId(), next.teamId());
    if (moved) {
      teamPermissions.place(
          spaceId,
          eventId,
          targetUserId,
          next.teamId(),
          next.unassigned(),
          actorId,
          clock.instant());
    }
    return eventUsers
        .findOperator(spaceId, eventId, targetUserId)
        .orElseThrow(() -> new IllegalStateException("operator disappeared"));
  }

  /** {@code teamId} of a body, absent or null for the 준비팀; anything else is a 400. */
  public static UUID optionalTeam(JsonNode body) {
    if (body == null || !body.isObject()) {
      return null;
    }
    JsonNode node = body.get(TeamScope.TEAM_FIELD);
    if (node == null || node.isNull()) {
      return null;
    }
    if (!node.isString()) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", TeamScope.TEAM_FIELD));
    }
    try {
      return UUID.fromString(node.asString());
    } catch (IllegalArgumentException exception) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", TeamScope.TEAM_FIELD));
    }
  }

  private UUID ownerOf(UUID actorId, UUID eventId) {
    UUID spaceId = location(eventId).spaceId();
    operators.requireEventOwner(actorId, spaceId, eventId);
    return spaceId;
  }

  private EventLocation location(UUID eventId) {
    return events
        .findLocation(eventId)
        .orElseThrow(() -> new SceneException(ErrorCode.RESOURCE_NOT_FOUND));
  }

  private void existing(UUID spaceId, UUID eventId, UUID teamId) {
    if (teams.find(spaceId, eventId, teamId) == null) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
  }

  private void writable(UUID spaceId, UUID eventId) {
    EventRow locked = events.getForUpdate(spaceId, eventId);
    if (ARCHIVED.equals(locked.lifecycleStatus())) {
      throw new SceneException(ErrorCode.EVENT_ARCHIVED);
    }
  }

  private TeamViews.Team one(UUID spaceId, UUID eventId, UUID teamId) {
    LocalDate today = LocalDate.now(clock.withZone(location(eventId).zone()));
    return teams.summaries(spaceId, eventId, teamId, today).stream()
        .findFirst()
        .map(TeamViews.Team::of)
        .orElseThrow(() -> new IllegalStateException("team disappeared"));
  }

  private static String requiredName(JsonNode body) {
    JsonNode node = body == null || !body.isObject() ? null : body.get("name");
    if (node == null || !node.isString()) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "name"));
    }
    String name = node.asString().strip();
    if (name.isEmpty() || name.codePointCount(0, name.length()) > NAME_MAX) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "name"));
    }
    return name;
  }
}
