package app.scene.event.group;

import java.util.List;
import java.util.UUID;

/** Response bodies of the group writes (api.md "조 편성"). */
public final class GroupResults {

  private GroupResults() {}

  /** Create and rename. */
  public record GroupWritten(Group group, long boardVersion) {}

  /** Delete. {@code unassignedCount} is the people this deletion left unassigned. */
  public record GroupDeleted(int unassignedCount, long boardVersion) {}

  /** Reorder. */
  public record BoardVersion(long boardVersion) {}

  /** Assignment changes. */
  public record Assigned(int changed, int alreadyApplied, long boardVersion) {}

  /** Leader and deputy replacement. {@code deputyIds} holds 0–1 ids (DEC-112). */
  public record LeadersWritten(
      Group group, List<UUID> leaderIds, List<UUID> deputyIds, long boardVersion) {}

  /** Leaders appointed at once: the new groups in board order (DEC-112). */
  public record Appointed(List<Group> groups, long boardVersion) {}

  /**
   * Reset of the working copy. {@code unassigned} is the people taken out of a group, {@code
   * deletedGroups} the groups removed.
   */
  public record Reset(int unassigned, int deletedGroups, long boardVersion) {}

  /** One participant's application phone for the board's 인적사항 (#956); null when none. */
  public record Contact(String phone) {}
}
