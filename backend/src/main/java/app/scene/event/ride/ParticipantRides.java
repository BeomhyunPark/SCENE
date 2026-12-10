package app.scene.event.ride;

import java.time.Instant;
import java.time.LocalDate;

/**
 * {@code GET /api/v1/participant/rides} (api.md "차량"). {@code myRide} is set only for {@code
 * ASSIGNED}. No participant id, rider list, capacity or driver note anywhere.
 */
public record ParticipantRides(String status, Instant publishedAt, MyRide myRide) {

  static final String NOT_ELIGIBLE = "NOT_ELIGIBLE";
  static final String NOT_PUBLISHED = "NOT_PUBLISHED";
  static final String UNASSIGNED = "UNASSIGNED";
  static final String ASSIGNED = "ASSIGNED";

  /** {@code departureDate} is the event's first day plus {@code departureDay − 1}, or null. */
  public record MyRide(
      String name,
      String meetingPoint,
      Integer departureDay,
      LocalDate departureDate,
      String departureTime) {}
}
