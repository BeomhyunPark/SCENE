package app.scene.event.checkin;

import java.util.HashSet;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * Whether a participant may see their own group and room (DEC-110). The one place that rule lives:
 * the participant group and room reads, the leader's member detail and the publication
 * notifications all ask here.
 *
 * <ul>
 *   <li>Checked in means the current {@code checkins} row is {@code CHECKED_IN}, by QR or by hand.
 *       An operator's cancel hides both again.
 *   <li>Group: checked in, or a leader in the latest group publication (they see their group,
 *       members and member detail before arriving).
 *   <li>Room: checked in only, leaders included. Rooms in a leader's member list follow the
 *       leader's own check-in.
 * </ul>
 *
 * Schedule, notices, the arrival QR and the application status do not ask here; they stay visible.
 */
@Component
public class PlacementReveal {

  private final CheckInRepository checkIns;

  public PlacementReveal(CheckInRepository checkIns) {
    this.checkIns = checkIns;
  }

  public boolean checkedIn(UUID spaceId, UUID eventId, UUID participantId) {
    return !checkIns.checkedInIds(spaceId, eventId, participantId).isEmpty();
  }

  /** Every participant of the event who is checked in now, for notification recipients. */
  public Set<UUID> checkedIn(UUID spaceId, UUID eventId) {
    return new HashSet<>(checkIns.checkedInIds(spaceId, eventId, null));
  }

  public static boolean seesGroup(boolean checkedIn, boolean publishedLeader) {
    return checkedIn || publishedLeader;
  }

  public static boolean seesRoom(boolean checkedIn) {
    return checkedIn;
  }
}
