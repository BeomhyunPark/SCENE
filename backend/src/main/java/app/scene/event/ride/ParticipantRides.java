package app.scene.event.ride;

import app.scene.event.headcount.HeadcountViews.RideCount;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

/**
 * {@code GET /api/v1/participant/rides} (api.md "차량"). {@code myRides} are the participant's rides
 * of every lane in trip order (DEC-134) and {@code myRide} is the first of them, kept for the
 * vehicle-only card; both are set only for {@code ASSIGNED}. No participant id, rider list,
 * capacity or driver note anywhere.
 */
public record ParticipantRides(
    String status, Instant publishedAt, MyRide myRide, List<MyRide> myRides) {

  static final String NOT_ELIGIBLE = "NOT_ELIGIBLE";
  static final String NOT_PUBLISHED = "NOT_PUBLISHED";
  static final String UNASSIGNED = "UNASSIGNED";
  static final String ASSIGNED = "ASSIGNED";

  static ParticipantRides without(String status, Instant publishedAt) {
    return new ParticipantRides(status, publishedAt, null, null);
  }

  /**
   * {@code departureDate} is the event's first day plus {@code departureDay − 1}, or null; {@code
   * arrivalDate} likewise. For a flight {@code meetingPoint} is the departure airport and {@code
   * arrival*} the arrival airport and local time; a vehicle has them null. {@code headcount} is set
   * only for the 담당 of the ride and a 조장 who has members in it (DEC-176).
   */
  public record MyRide(
      String name,
      String meetingPoint,
      Integer departureDay,
      LocalDate departureDate,
      String departureTime,
      String leg,
      String kind,
      String arrivalPoint,
      Integer arrivalDay,
      LocalDate arrivalDate,
      String arrivalTime,
      RideCount headcount) {}
}
