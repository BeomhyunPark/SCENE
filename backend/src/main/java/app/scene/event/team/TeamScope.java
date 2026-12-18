package app.scene.event.team;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.event.feature.EventFeature;
import app.scene.event.feature.EventFeatureRepository;
import app.scene.event.team.mapper.TeamMapper;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * Which tasks a reader sees (#1273). The 준비팀 (no team: every OWNER and MANAGER, and a STAFF in no
 * team) sees every task; a STAFF in a team sees that team's tasks and nothing of the 준비팀's.
 */
@Component
public class TeamScope {

  public static final String TEAM_FIELD = "teamId";

  private final TeamMapper teams;
  private final EventFeatureRepository features;

  public TeamScope(TeamMapper teams, EventFeatureRepository features) {
    this.teams = teams;
    this.features = features;
  }

  /** The reader's team, or null for the 준비팀. */
  public UUID memberTeam(UUID spaceId, UUID eventId, UUID userId) {
    return teams.findMemberTeam(spaceId, eventId, userId);
  }

  /** Where the operator stands, or null for an OWNER, a MANAGER or no operator: the 준비팀. */
  public PlacementRow placement(UUID spaceId, UUID eventId, UUID userId) {
    return teams.findPlacement(spaceId, eventId, userId);
  }

  /** Whether 팀 is on, the only time a new operator starts in 미배정. */
  public boolean teamsOn(UUID spaceId, UUID eventId) {
    return features.find(spaceId, eventId).contains(EventFeature.TEAMS);
  }

  public UUID taskTeam(UUID spaceId, UUID eventId, UUID taskId) {
    return teams.findTaskTeam(spaceId, eventId, taskId);
  }

  public void setTaskTeam(UUID spaceId, UUID eventId, UUID taskId, UUID teamId) {
    if (teams.setTaskTeam(spaceId, eventId, taskId, teamId) != 1) {
      throw new IllegalStateException("task team was not saved");
    }
  }

  /** The 준비팀 sees every task, a team its own only. */
  public static boolean sees(UUID readerTeam, UUID taskTeam) {
    return readerTeam == null || readerTeam.equals(taskTeam);
  }

  /** 404 when the reader's team does not see the task, so a team cannot tell it exists. */
  public void requireSees(UUID spaceId, UUID eventId, UUID taskId, UUID userId) {
    UUID reader = memberTeam(spaceId, eventId, userId);
    if (reader != null && !reader.equals(taskTeam(spaceId, eventId, taskId))) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
  }

  /** A team of this event, or 400 on {@code teamId}. Null stays null: the 준비팀. */
  public UUID requireTeam(UUID spaceId, UUID eventId, UUID teamId) {
    if (teamId != null && teams.find(spaceId, eventId, teamId) == null) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", TEAM_FIELD));
    }
    return teamId;
  }

  /**
   * Whether {@code userId} is an operator of the task's team: the 준비팀 for a 준비팀 task. A STAFF in
   * 미배정 is in no team, so is never one.
   */
  public boolean sameTeam(UUID spaceId, UUID eventId, UUID userId, UUID taskTeam) {
    PlacementRow placement = placement(spaceId, eventId, userId);
    if (placement == null) {
      return taskTeam == null;
    }
    return !placement.unassigned() && Objects.equals(placement.teamId(), taskTeam);
  }
}
