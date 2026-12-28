package app.scene.event.ride;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Stored content of one ride publication (DEC-118, api.md "차량"): rides of every lane in board order
 * with the ids of their active riders at publication time. {@code departureTime} and {@code
 * arrivalTime} are {@code HH:mm}. No driver note; people are ids only. The flight fields come last
 * (DEC-134) so older snapshots read with them null. {@code carpool} (DEC-170) marks a participant's
 * car: {@code rideId} is the driver's participant id and the stored name is {@link #CARPOOL_NAME},
 * so a snapshot names no one.
 */
public record RideSnapshot(List<SnapshotRide> rides) {

  /** Stored in place of a driver's name, and used in notification texts. */
  public static final String CARPOOL_NAME = "카풀";

  public static final RideSnapshot EMPTY = new RideSnapshot(List.of());

  /** The ride of each participant in {@code lane}. */
  public Map<UUID, SnapshotRide> placements(RideLane lane) {
    Map<UUID, SnapshotRide> out = new HashMap<>();
    for (SnapshotRide ride : rides) {
      if (!ride.lane().equals(lane)) {
        continue;
      }
      for (UUID id : ride.memberIds()) {
        out.put(id, ride);
      }
    }
    return out;
  }

  /** Whether the participant is on any ride of the snapshot. */
  public boolean contains(UUID participantId) {
    return rides.stream().anyMatch(ride -> ride.memberIds().contains(participantId));
  }

  /** The participant's rides in lane order ({@link RideLane#ORDER}). */
  public List<SnapshotRide> ridesOf(UUID participantId) {
    return rides.stream()
        .filter(ride -> ride.memberIds().contains(participantId))
        .sorted(java.util.Comparator.comparingInt(ride -> ride.lane().rank()))
        .toList();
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
      List<UUID> memberIds,
      String kind,
      String arrivalPoint,
      Integer arrivalDay,
      String arrivalTime,
      Boolean carpool) {

    public boolean byDriver() {
      return Boolean.TRUE.equals(carpool);
    }

    /** {@code kind} is null in a snapshot written before DEC-134: a vehicle. */
    public RideLane lane() {
      return RideLane.of(leg, kind);
    }

    /** The same ride with other members. */
    public SnapshotRide withMembers(List<UUID> members) {
      return with(name, members);
    }

    public SnapshotRide withName(String shown) {
      return with(shown, memberIds);
    }

    private SnapshotRide with(String name, List<UUID> members) {
      return new SnapshotRide(
          rideId,
          leg,
          name,
          meetingPoint,
          departureDay,
          departureTime,
          capacity,
          sortOrder,
          members,
          kind,
          arrivalPoint,
          arrivalDay,
          arrivalTime,
          carpool);
    }
  }
}
