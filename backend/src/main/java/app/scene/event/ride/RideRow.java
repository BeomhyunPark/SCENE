package app.scene.event.ride;

import java.time.LocalTime;
import java.util.UUID;

/**
 * One stored ride of the working copy, a vehicle or a flight (DEC-134). Null fields are "not set".
 * The {@code arrival*} fields are for flights; a vehicle keeps them null. A {@code carpool} is the
 * car of a participant who offers seats (DEC-170): its id is the driver's participant id and its
 * values are the driver's current answers, also before anyone is put in it. {@code
 * leadParticipantId} is the 담당 (DEC-176) while they are in the ride.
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
    int version,
    boolean carpool,
    UUID leadParticipantId) {

  public RideLane lane() {
    return RideLane.of(leg, kind);
  }
}
