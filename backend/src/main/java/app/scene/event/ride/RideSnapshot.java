package app.scene.event.ride;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Stored content of one ride publication (DEC-113, api.md "차량"): vehicles in board order with the
 * ids of their active riders at publication time. {@code departureTime} is {@code HH:mm}. No driver
 * note; people are ids only.
 */
public record RideSnapshot(List<SnapshotRide> rides) {

  public static final RideSnapshot EMPTY = new RideSnapshot(List.of());

  /** The vehicle of each participant in the snapshot. */
  public Map<UUID, SnapshotRide> placements() {
    Map<UUID, SnapshotRide> out = new HashMap<>();
    for (SnapshotRide ride : rides) {
      for (UUID id : ride.memberIds()) {
        out.put(id, ride);
      }
    }
    return out;
  }

  public record SnapshotRide(
      UUID rideId,
      String leg,
      String name,
      String meetingPoint,
      Integer departureDay,
      String departureTime,
      Integer capacity,
      int sortOrder,
      List<UUID> memberIds) {}
}
