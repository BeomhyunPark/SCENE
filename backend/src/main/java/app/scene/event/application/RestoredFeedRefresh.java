package app.scene.event.application;

import app.scene.event.feed.FeedArea;
import app.scene.event.feed.ParticipantFeedVersions;
import app.scene.event.group.GroupRepository;
import app.scene.event.ride.RideRepository;
import app.scene.event.room.RoomRepository;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

/**
 * Moves the participants' {@code GROUPS} and {@code ROOMS} refresh values (DEC-080 §4) when a
 * withdrawn person comes back, by an operator restore or by applying again (DEC-084 §3, §5). Both
 * paths publish {@link ApplicationStatusChanged} {@code RESTORED} from {@code
 * ApplicationStatusChanges.record}; a plain {@code EventListener} runs in that transaction, so a
 * rollback leaves the values as they were. The restored person stays unassigned in the published
 * views until the next publication ({@link ApplicationStatusChanges#withdrawnSince}); the bump
 * makes every open group and room card read that again instead of keeping what it showed before.
 * Only an area that has a publication moves.
 */
@Component
public class RestoredFeedRefresh {

  private final GroupRepository groups;
  private final RoomRepository rooms;
  private final RideRepository rides;
  private final ParticipantFeedVersions feedVersions;

  public RestoredFeedRefresh(
      GroupRepository groups,
      RoomRepository rooms,
      RideRepository rides,
      ParticipantFeedVersions feedVersions) {
    this.groups = groups;
    this.rooms = rooms;
    this.rides = rides;
    this.feedVersions = feedVersions;
  }

  @EventListener
  public void onStatusChanged(ApplicationStatusChanged change) {
    if (!ApplicationStatusChanged.RESTORED.equals(change.action())) {
      return;
    }
    if (groups.latestPublication(change.spaceId(), change.eventId()).isPresent()) {
      feedVersions.bump(change.spaceId(), change.eventId(), FeedArea.GROUPS);
    }
    if (rooms.published(change.spaceId(), change.eventId())) {
      feedVersions.bump(change.spaceId(), change.eventId(), FeedArea.ROOMS);
    }
    if (rides.published(change.spaceId(), change.eventId())) {
      feedVersions.bump(change.spaceId(), change.eventId(), FeedArea.RIDES);
    }
  }
}
