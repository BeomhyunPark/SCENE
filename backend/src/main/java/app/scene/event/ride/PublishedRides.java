package app.scene.event.ride;

import java.time.Instant;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * The one read of "which vehicle is this participant in" by the latest ride publication (DEC-113
 * §12), for the 참가 현황 table and CSV. The working copy is never read here. People a withdraw removed
 * after the publication are already left out.
 */
@Component
public class PublishedRides {

  private final RideRepository rides;

  public PublishedRides(RideRepository rides) {
    this.rides = rides;
  }

  /** A vehicle as other screens show it. */
  public record PublishedRide(UUID rideId, String name) {}

  /** Vehicles of the latest publication by participant id; empty before the first publication. */
  public record Placements(Instant publishedAt, Map<UUID, PublishedRide> byParticipant) {

    static final Placements NONE = new Placements(null, Map.of());

    /** The participant's published vehicle, or null. */
    public PublishedRide of(UUID participantId) {
      return participantId == null ? null : byParticipant.get(participantId);
    }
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
    Map<UUID, PublishedRide> out = new HashMap<>();
    for (RideSnapshot.SnapshotRide ride : latest.get().snapshot().rides()) {
      PublishedRide published = new PublishedRide(ride.rideId(), ride.name());
      for (UUID id : ride.memberIds()) {
        out.put(id, published);
      }
    }
    return new Placements(latest.get().publishedAt(), Collections.unmodifiableMap(out));
  }
}
