package app.scene.event.team;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.event.team.mapper.TeamMapper;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

/**
 * The teams that see a schedule item (#1273). A team STAFF reads only the items shared with their
 * team, and only their title, time and place; an item shared with no team is the 준비팀's alone.
 */
@Component
public class TeamSchedule {

  public static final String FIELD = "teamIds";

  private final TeamMapper teams;

  public TeamSchedule(TeamMapper teams) {
    this.teams = teams;
  }

  /** Item id to its teams, for every item of the event that is shared with a team. */
  public Map<UUID, List<UUID>> itemTeams(UUID spaceId, UUID eventId) {
    Map<UUID, List<UUID>> out = new HashMap<>();
    for (ScheduleItemTeamRow row : teams.scheduleItemTeams(spaceId, eventId)) {
      out.computeIfAbsent(row.itemId(), key -> new ArrayList<>()).add(row.teamId());
    }
    return out;
  }

  /** {@code {"teamIds": [...]}}: teams of this event, or 400 on {@code teamIds}. */
  public List<UUID> read(UUID spaceId, UUID eventId, JsonNode body) {
    JsonNode node = body == null ? null : body.get(FIELD);
    if (node == null || !node.isArray()) {
      throw invalid();
    }
    Set<UUID> out = new LinkedHashSet<>();
    for (JsonNode one : node) {
      if (!one.isString()) {
        throw invalid();
      }
      UUID teamId;
      try {
        teamId = UUID.fromString(one.asString());
      } catch (IllegalArgumentException e) {
        throw invalid();
      }
      if (teams.find(spaceId, eventId, teamId) == null) {
        throw invalid();
      }
      out.add(teamId);
    }
    return List.copyOf(out);
  }

  /** Replaces the item's teams. The caller has locked the event and found the item. */
  public void replace(UUID spaceId, UUID eventId, UUID itemId, List<UUID> teamIds) {
    teams.clearScheduleItemTeams(spaceId, eventId, itemId);
    for (UUID teamId : teamIds) {
      teams.insertScheduleItemTeam(spaceId, eventId, itemId, teamId);
    }
  }

  private static SceneException invalid() {
    return new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", FIELD));
  }
}
