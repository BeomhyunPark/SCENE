package app.scene.event.ride;

import app.scene.event.headcount.HeadcountService;
import app.scene.event.headcount.HeadcountViews.RideCount;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.lifecycle.EventRow;
import app.scene.event.participant.ParticipantSelf;
import app.scene.event.ride.RideSnapshot.SnapshotRide;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The signed-in participant's rides in the latest ride publication (api.md "차량", DEC-118, DEC-134):
 * one per lane, vehicles and flights. Reads only the session's event and participant and only the
 * latest publication; neither the event state nor the check-in matters (DEC-118 §9). Reads write no
 * audit row.
 */
@Service
public class ParticipantRideService {

  private final RideRepository rides;
  private final EventRepository events;
  private final HeadcountService headcounts;

  public ParticipantRideService(
      RideRepository rides, EventRepository events, HeadcountService headcounts) {
    this.rides = rides;
    this.events = events;
    this.headcounts = headcounts;
  }

  @Transactional(readOnly = true)
  public ParticipantRides current(ParticipantSelf self) {
    UUID spaceId = self.spaceId();
    UUID eventId = self.eventId();
    UUID selfId = self.participantId();
    RidePerson me =
        rides.people(spaceId, eventId, RideLane.DEFAULT, List.of(selfId)).stream()
            .findFirst()
            .orElse(null);
    if (me == null || !me.submitted()) {
      return ParticipantRides.without(ParticipantRides.NOT_ELIGIBLE, null);
    }
    Optional<RidePublication> latest = rides.latestPublication(spaceId, eventId);
    if (latest.isEmpty()) {
      return ParticipantRides.without(ParticipantRides.NOT_PUBLISHED, null);
    }
    List<SnapshotRide> mine = latest.get().snapshot().ridesOf(selfId);
    if (mine.isEmpty()) {
      return ParticipantRides.without(ParticipantRides.UNASSIGNED, latest.get().publishedAt());
    }
    EventRow event = events.find(spaceId, eventId).orElse(null);
    Map<UUID, RideCount> counts =
        headcounts.rideCounts(spaceId, eventId, selfId, latest.get().snapshot());
    List<ParticipantRides.MyRide> out =
        mine.stream().map(ride -> myRide(ride, event, counts.get(ride.rideId()))).toList();
    return new ParticipantRides(
        ParticipantRides.ASSIGNED, latest.get().publishedAt(), out.get(0), out);
  }

  private static ParticipantRides.MyRide myRide(
      SnapshotRide ride, EventRow event, RideCount headcount) {
    RideLane lane = ride.lane();
    return new ParticipantRides.MyRide(
        ride.name(),
        ride.meetingPoint(),
        ride.departureDay(),
        RideService.departureDate(event, ride.departureDay()),
        ride.departureTime(),
        lane.leg(),
        lane.kind(),
        ride.arrivalPoint(),
        ride.arrivalDay(),
        RideService.departureDate(event, ride.arrivalDay()),
        ride.arrivalTime(),
        headcount);
  }
}
