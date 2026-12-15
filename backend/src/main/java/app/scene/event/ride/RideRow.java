package app.scene.event.ride;

import java.time.LocalTime;
import java.util.UUID;

/**
 * One stored ride of the working copy, a vehicle or a flight (DEC-134). Null fields are "not set".
 * The {@code arrival*} fields are for flights; a vehicle keeps them null.
 */
public record RideRow(
    UUID rideId,
    String leg,
    String kind,
    String name,
    String meetingPoint,
    Integer departureDay,
    LocalTime departureTime,
    String arrivalPoint,
    Integer arrivalDay,
    LocalTime arrivalTime,
    Integer capacity,
    String driverNote,
    int sortOrder,
    int version) {

  public RideLane lane() {
    return RideLane.of(leg, kind);
  }
}
