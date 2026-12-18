package app.scene.event.team;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** Response shapes of the team routes (#1273). */
public final class TeamViews {

  private TeamViews() {}

  /** {@code myTeamId} is null for the 준비팀, who see every team; a team sees its own only. */
  public record Board(UUID myTeamId, List<Team> items) {
    public Board {
      items = List.copyOf(items);
    }
  }

  /** "방송팀 3/5": tasks done of those not cancelled; {@code overdueSince} only when one is late. */
  public record Team(
      UUID teamId, String name, int members, int done, int total, LocalDate overdueSince) {

    static Team of(TeamSummaryRow row) {
      return new Team(
          row.teamId(), row.name(), row.members(), row.done(), row.total(), row.overdueSince());
    }
  }
}
