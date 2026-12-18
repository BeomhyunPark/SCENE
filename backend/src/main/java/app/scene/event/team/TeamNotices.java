package app.scene.event.team;

import app.scene.event.team.mapper.TeamMapper;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

/**
 * The teams that read a notice (#1273). The 준비팀 picks them when writing; a team STAFF reads only
 * the published notices shared with their team, and hears of them. A notice shared with no team is
 * the 준비팀's alone.
 */
@Component
public class TeamNotices {

  private final TeamMapper teams;
  private final TeamSchedule schedule;

  public TeamNotices(TeamMapper teams, TeamSchedule schedule) {
    this.teams = teams;
    this.schedule = schedule;
  }

  /** Notice id to its teams, for every notice of the event that is shared with a team. */
  public Map<UUID, List<UUID>> noticeTeams(UUID spaceId, UUID eventId) {
    Map<UUID, List<UUID>> out = new HashMap<>();
    for (NoticeTeamRow row : teams.noticeTeams(spaceId, eventId)) {
      out.computeIfAbsent(row.noticeId(), key -> new ArrayList<>()).add(row.teamId());
    }
    return out;
  }

  /** {@code teamIds} of a body, null when left out; teams of this event, or 400. */
  public List<UUID> readOptional(UUID spaceId, UUID eventId, JsonNode body) {
    if (body == null || !body.has(TeamSchedule.FIELD)) {
      return null;
    }
    return schedule.read(spaceId, eventId, body);
  }

  /** Replaces the notice's teams. The caller has locked the event and found the notice. */
  public void replace(UUID spaceId, UUID eventId, UUID noticeId, List<UUID> teamIds) {
    teams.clearNoticeTeams(spaceId, eventId, noticeId);
    for (UUID teamId : teamIds) {
      teams.insertNoticeTeam(spaceId, eventId, noticeId, teamId);
    }
  }

  public List<UUID> members(UUID spaceId, UUID eventId, List<UUID> teamIds) {
    return teamIds.isEmpty() ? List.of() : teams.teamMemberIds(spaceId, eventId, teamIds);
  }
}
