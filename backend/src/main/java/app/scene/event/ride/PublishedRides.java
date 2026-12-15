package app.scene.event.ride;

import java.time.Instant;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * The one read of "which vehicle is this participant in" by the latest ride publication (DEC-118
 * §12), for the 참가 현황 table and CSV. With flights (DEC-134) a person can be on one ride per lane;
 * {@code name} joins them in trip order with " · " and {@code segments} keeps each. The working
 * copy is never read here. People a withdraw removed after the publication are already left out.
 */
@Component
public class PublishedRides {

  private final RideRepository rides;

  public PublishedRides(RideRepository rides) {
    this.rides = rides;
  }

  /**
   * A participant's published rides as other screens show them: {@code rideId} is the first lane's,
   * {@code name} all names joined.
   */
  public record PublishedRide(UUID rideId, String name, List<Segment> segments) {}

  /** One ride of {@link PublishedRide}. */
  public record Segment(UUID rideId, String name) {}

  /** Vehicles of the latest publication by participant id; empty before the first publication. */
  public record Placements(Instant publishedAt, Map<UUID, PublishedRide> byParticipant) {

    static final Placements NONE = new Placements(null, Map.of());

    /** The participant's published vehicle, or null. */
    public PublishedRide of(UUID participantId) {
      return participantId == null ? null : byParticipant.get(participantId);
    }
  }

  private static PublishedRide published(List<RideSnapshot.SnapshotRide> rides) {
    List<Segment> segments =
        rides.stream().map(ride -> new Segment(ride.rideId(), ride.name())).toList();
    return new PublishedRide(
        segments.get(0).rideId(),
        String.join(" · ", segments.stream().map(Segment::name).toList()),
        segments);
  }

  /** Whether the event has a ride publication. */
  public boolean exists(UUID spaceId, UUID eventId) {
    return rides.published(spaceId, eventId);
  }

  /** Participant → vehicle of the latest publication. One publication read. */
  public Placements placements(UUID spaceId, UUID eventId) {
    Optional<RidePublication> latest = rides.latestPublication(spaceId, eventId);
    if (latest.isEmpty()) {
      return Placements.NONE;
    }
    RideSnapshot snapshot = latest.get().snapshot();
    Map<UUID, PublishedRide> out = new HashMap<>();
    for (RideSnapshot.SnapshotRide ride : snapshot.rides()) {
      for (UUID id : ride.memberIds()) {
        out.computeIfAbsent(id, person -> published(snapshot.ridesOf(person)));
      }
    }
    return new Placements(latest.get().publishedAt(), Collections.unmodifiableMap(out));
  }
}
