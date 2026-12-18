package app.scene.event.team;

import java.util.UUID;

/**
 * Where a STAFF stands on an event (#1273): in a team ({@code teamId}), 미배정 ({@code unassigned}),
 * or neither: the 준비팀. Only a STAFF has a row; an OWNER or MANAGER is always the 준비팀.
 */
public record PlacementRow(UUID teamId, boolean unassigned) {

  public boolean prepTeam() {
    return teamId == null && !unassigned;
  }
}
