package app.scene.event.ride;

import app.scene.event.lifecycle.EventRepository;
import app.scene.event.lifecycle.EventRow;
import app.scene.event.participant.ParticipantSelf;
import app.scene.event.ride.RideSnapshot.SnapshotRide;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The signed-in participant's vehicle in the latest ride publication (api.md "차량", DEC-113). Reads
 * only the session's event and participant and only the latest publication; neither the event state
 * nor the check-in matters (DEC-113 §9). Reads write no audit row.
 */
@Service
public class ParticipantRideService {

  private final RideRepository rides;
  private final EventRepository events;

  public ParticipantRideService(RideRepository rides, EventRepository events) {
    this.rides = rides;
    this.events = events;
  }

  @Transactional(readOnly = true)
  public ParticipantRides current(ParticipantSelf self) {
    UUID spaceId = self.spaceId();
    UUID eventId = self.eventId();
    UUID selfId = self.participantId();
    RidePerson me =
        rides.people(spaceId, eventId, List.of(selfId)).stream().findFirst().orElse(null);
    if (me == null || !me.submitted()) {
      return new ParticipantRides(ParticipantRides.NOT_ELIGIBLE, null, null);
    }
    Optional<RidePublication> latest = rides.latestPublication(spaceId, eventId);
    if (latest.isEmpty()) {
      return new ParticipantRides(ParticipantRides.NOT_PUBLISHED, null, null);
    }
    SnapshotRide mine = latest.get().snapshot().placements().get(selfId);
    if (mine == null) {
      return new ParticipantRides(ParticipantRides.UNASSIGNED, latest.get().publishedAt(), null);
    }
    EventRow event = events.find(spaceId, eventId).orElse(null);
    return new ParticipantRides(
        ParticipantRides.ASSIGNED,
        latest.get().publishedAt(),
        new ParticipantRides.MyRide(
            mine.name(),
            mine.meetingPoint(),
            mine.departureDay(),
            RideService.departureDate(event, mine.departureDay()),
            mine.departureTime()));
  }
}
