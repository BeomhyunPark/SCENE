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
   * One vehicle of the working copy with its active rider count and warnings. The board, create and
   * edit all answer with this shape. {@code departureTime} is {@code HH:mm}.
   */
  public record BoardRide(
      UUID rideId,
      String leg,
      String name,
      String meetingPoint,
      Integer departureDay,
      String departureTime,
      Integer capacity,
      String driverNote,
      int sortOrder,
      int version,
      long memberCount,
      List<Warning> warnings) {}

  /** {@code OVER_CAPACITY} with the count and the capacity. */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record Warning(String code, Long count, Integer capacity) {

    public static final String OVER_CAPACITY = "OVER_CAPACITY";
  }

  /** {@code GET …/ride-board}. */
  public record Board(
      String eventStatus,
      long boardVersion,
      boolean transportAsked,
      List<BoardRide> rides,
      List<BoardPerson> participants,
      List<Withdrawn> withdrawn,
      PublicationSummary publication,
      List<BoardGroup> groups,
      List<BoardDay> days) {}

  /** The answer of TRANSPORT_IN while its option is shown. */
  public record Transport(String optionId, String label) {}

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
      boolean wantsRide,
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

  /** {@code publication} of the board. */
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
