package app.scene.event.team;

import app.scene.common.permission.Permission;
import app.scene.event.team.mapper.TeamMapper;
import app.scene.space.EventUserPermissionRepository;
import app.scene.space.PermissionOverride;
import java.time.Instant;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * A team STAFF's starting permissions (#1273), stored as ordinary overrides so every permission
 * check and the OWNER's 권한 창 read them as they read any other: {@code TASK_WRITE} on (scoped to the
 * team's own tasks by {@link TeamScope}) and {@code CHECKIN_WRITE} off. Names, fees and contacts
 * stay off as for every STAFF. Leaving the team takes both rows away again.
 */
@Component
public class TeamPermissions {

  static final Map<Permission, String> TEAM_DEFAULTS =
      Map.of(Permission.TASK_WRITE, "GRANT", Permission.CHECKIN_WRITE, "REVOKE");

  private final EventUserPermissionRepository permissions;
  private final TeamMapper teams;

  public TeamPermissions(EventUserPermissionRepository permissions, TeamMapper teams) {
    this.permissions = permissions;
    this.teams = teams;
  }

  /**
   * Sets an operator's team (null: the 준비팀) and the overrides that go with it. The caller has
   * checked the team exists and the operator is a STAFF.
   */
  public void place(
      UUID spaceId, UUID eventId, UUID userId, UUID teamId, UUID actorId, Instant at) {
    place(spaceId, eventId, userId, teamId, false, actorId, at);
  }

  /**
   * {@link #place} that may also put the STAFF in 미배정, who keeps no override at all: what they may
   * open is decided by the request guard alone, and the OWNER sets their permissions once they are
   * placed.
   */
  public void place(
      UUID spaceId,
      UUID eventId,
      UUID userId,
      UUID teamId,
      boolean unassigned,
      UUID actorId,
      Instant at) {
    PlacementRow before = teams.findPlacement(spaceId, eventId, userId);
    if (teams.setPlacement(spaceId, eventId, userId, teamId, unassigned) != 1) {
      throw new IllegalStateException("operator placement was not saved");
    }
    if (unassigned) {
      permissions.delete(spaceId, eventId, userId);
    } else if (teamId != null) {
      join(spaceId, eventId, userId, actorId, at);
    } else if (before != null && before.teamId() != null) {
      leave(spaceId, eventId, userId);
    }
  }

  public void join(UUID spaceId, UUID eventId, UUID userId, UUID actorId, Instant at) {
    Map<String, String> stored = new HashMap<>();
    for (PermissionOverride row : permissions.findAll(spaceId, eventId, userId)) {
      stored.put(row.permission(), row.effect());
    }
    for (Map.Entry<Permission, String> one : TEAM_DEFAULTS.entrySet()) {
      String key = one.getKey().name();
      String current = stored.get(key);
      if (current == null) {
        permissions.save(spaceId, eventId, userId, key, one.getValue(), actorId, at);
      } else if (!current.equals(one.getValue())) {
        permissions.update(spaceId, eventId, userId, key, one.getValue(), actorId, at);
      }
    }
  }

  public void leave(UUID spaceId, UUID eventId, UUID userId) {
    for (Permission key : TEAM_DEFAULTS.keySet()) {
      permissions.deleteOne(spaceId, eventId, userId, key.name());
    }
  }
}
