package app.scene.event.ride;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** Response bodies of the vehicle paths (api.md "차량"). */
public final class RideViews {

  private RideViews() {}

  /**
   * One ride of the working copy (a vehicle or a flight, DEC-134) with its active rider count and
   * warnings. The board, create and edit all answer with this shape. {@code departureTime} and
   * {@code arrivalTime} are {@code HH:mm}; {@code arrival*} are null for a vehicle. A {@code
   * carpool} is a driving participant's car (DEC-170): {@code rideId} is the driver's participant
   * id and it cannot be edited, deleted or ordered. {@code leadParticipantId} is the 담당 who counts
   * the riders (DEC-176), null while they are not in the ride.
   */
  public record BoardRide(
      UUID rideId,
      String leg,
      String kind,
      String name,
      String meetingPoint,
      Integer departureDay,
      String departureTime,
      String arrivalPoint,
      Integer arrivalDay,
      String arrivalTime,
      Integer capacity,
      String driverNote,
      int sortOrder,
      int version,
      boolean carpool,
      long memberCount,
      List<Warning> warnings,
      UUID leadParticipantId) {}

  /** {@code OVER_CAPACITY} with the count and the capacity. */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record Warning(String code, Long count, Integer capacity) {

    public static final String OVER_CAPACITY = "OVER_CAPACITY";
  }

  /**
   * {@code GET …/ride-board[?leg=&kind=]}. {@code rides}, {@code participants[].rideId}, {@code
   * withdrawn} are of the lane read ({@code leg}, {@code kind}); {@code publication} covers the
   * whole board and {@code lanes} lists the lanes in use (DEC-134). {@code groups} are of the
   * latest group publication; {@code draftGroups} are the group working copy's, only for a reader
   * with {@code GROUP_WRITE} (DEC-168).
   */
  public record Board(
      String eventStatus,
      long boardVersion,
      boolean transportAsked,
      List<BoardRide> rides,
      List<BoardPerson> participants,
      List<Withdrawn> withdrawn,
      PublicationSummary publication,
      List<BoardGroup> groups,
      List<BoardGroup> draftGroups,
      List<BoardDay> days,
      String leg,
      String kind,
      List<BoardLane> lanes) {}

  /**
   * A lane in use: it has a ride, or it is the default lane of a board with no ride at all. Counts
   * are of that lane: a vehicle lane counts people who want a ride, a flight lane everyone active.
   */
  public record BoardLane(
      String leg,
      String kind,
      int rideCount,
      long eligibleCount,
      long assignedCount,
      long unassignedCount) {}

  /** The answer of TRANSPORT_IN while its option is shown. */
  public record Transport(String optionId, String label) {}

  /** The answer of GENDER while its option is shown (DEC-168). */
  public record Gender(String optionId, String label) {}

  /**
   * An active participant on the board. {@code group} is from the latest group publication; {@code
   * draftGroupId} is the group working copy's group, only for a reader with {@code GROUP_WRITE}.
   */
  public record BoardPerson(
      UUID participantId,
      UUID applicationId,
      String name,
      String cohort,
      Transport transport,
      Gender gender,
      boolean wantsRide,
      boolean wantsCarpool,
      String carpoolArea,
      GroupRef group,
      UUID draftGroupId,
      UUID rideId,
      UUID publishedRideId) {}

  public record GroupRef(UUID groupId, String name) {}

  /** A participant who is not active any more but still has an assignment row. */
  public record Withdrawn(UUID participantId, String name, UUID rideId) {}

  public record BoardGroup(UUID groupId, String name, int sortOrder) {}

  /** An event day and its date, for picking the departure day. */
  public record BoardDay(int day, LocalDate date) {}

  /**
   * {@code publication} of the board. The counts add up the lanes in use, so a person on a bus and
   * a flight counts twice in {@code assignedCount}; with only vehicles going there it is as before.
   */
  public record PublicationSummary(
      Instant lastPublishedAt,
      String lastPublishedByDisplayName,
      Long lastPublishedBoardVersion,
      long activeCount,
      long eligibleCount,
      long assignedCount,
      long unassignedCount,
      long changedParticipantCount,
      long rideChanges,
      boolean hasUnpublishedChanges) {}

  /** Create and edit. */
  public record RideWritten(BoardRide ride, long boardVersion) {}

  /** Delete. {@code unassignedCount} counts the rows this deletion removed, withdrawn included. */
  public record RideDeleted(int unassignedCount, long boardVersion) {}

  /** Reorder. */
  public record BoardVersion(long boardVersion) {}

  /** Assignment changes. {@code rides} are the vehicles people came into or left. */
  public record Assigned(
      int changed, int alreadyApplied, long boardVersion, List<RideState> rides) {}

  public record RideState(UUID rideId, long memberCount, List<Warning> warnings) {}

  /**
   * {@code POST …/rides/publish}. For {@code ALREADY_PUBLISHED} the id and time are the latest
   * publication's and the change and notification counts are 0.
   */
  public record PublishResult(
      String result,
      UUID publicationId,
      Instant publishedAt,
      long boardVersion,
      long assignedCount,
      long unassignedCount,
      long changedParticipantCount,
      long ridesWithWarnings,
      long notifiedCount) {

    public static final String PUBLISHED = "PUBLISHED";
    public static final String ALREADY_PUBLISHED = "ALREADY_PUBLISHED";
  }
}
