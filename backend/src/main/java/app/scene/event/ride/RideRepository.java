package app.scene.event.ride;

import app.scene.event.application.ApplicationStatusChanges;
import app.scene.event.ride.mapper.RideMapper;
import app.scene.event.ride.param.RideParam;
import java.time.Instant;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/**
 * {@code rides}, {@code ride_assignments}, {@code ride_boards}, {@code ride_assignment_logs} and
 * {@code ride_publications}, scoped by space and event. Writers hold the event row lock. Assignment
 * reads and writes name their board lane (DEC-134).
 */
@Component
public class RideRepository {

  static final String MOVE = "MOVE";
  static final String RIDE_DELETED = "RIDE_DELETED";
  static final String WITHDRAWN = "WITHDRAWN";
  static final String ANSWER_CHANGED = "ANSWER_CHANGED";

  private final RideMapper rides;
  private final JsonMapper json;
  private final ApplicationStatusChanges statuses;

  public RideRepository(RideMapper rides, JsonMapper json, ApplicationStatusChanges statuses) {
    this.rides = rides;
    this.json = json;
    this.statuses = statuses;
  }

  /** 0 before the first change. */
  public long boardVersion(UUID spaceId, UUID eventId) {
    Long version = rides.findBoardVersion(RideParam.of(spaceId, eventId));
    return version == null ? 0 : version;
  }

  /** Adds 1 to the board version and returns the new value. */
  public long bumpBoardVersion(UUID spaceId, UUID eventId, Instant at) {
    return rides.bumpBoardVersion(RideParam.of(spaceId, eventId).at(at));
  }

  /**
   * Every ride of the event, lane by lane ({@link RideLane#ORDER}), each lane in board order. The
   * default lane ends with the cars of drivers who offer seats (DEC-170).
   */
  public List<RideRow> rides(UUID spaceId, UUID eventId) {
    List<RideRow> all = new ArrayList<>(rides.findRides(RideParam.of(spaceId, eventId)));
    all.sort(Comparator.comparingInt((RideRow ride) -> ride.lane().rank()));
    return all;
  }

  /** The rides of one lane in board order. */
  public List<RideRow> rides(UUID spaceId, UUID eventId, RideLane lane) {
    return rides.findRides(RideParam.of(spaceId, eventId).lane(lane.leg(), lane.kind()));
  }

  public Optional<RideRow> find(UUID spaceId, UUID eventId, UUID rideId) {
    return rides.findRides(RideParam.of(spaceId, eventId).ride(rideId)).stream().findFirst();
  }

  /**
   * Whether a ride of the same direction other than {@code exceptRideId} has {@code name}. Names
   * are unique per direction ({@code rides_name_per_leg}), vehicles and flights together.
   */
  public boolean nameTaken(UUID spaceId, UUID eventId, String leg, String name, UUID exceptRideId) {
    return rides.existsName(
        RideParam.of(spaceId, eventId).lane(leg, null).name(name).ride(exceptRideId));
  }

  /** The values of one ride as stored. {@code arrival*} are null for a vehicle. */
  public record Values(
      String name,
      String meetingPoint,
      Integer departureDay,
      LocalTime departureTime,
      String arrivalPoint,
      Integer arrivalDay,
      LocalTime arrivalTime,
      Integer capacity,
      String driverNote) {}

  /** Adds a ride at the end of its lane with version 0. */
  public void insert(
      UUID spaceId, UUID eventId, RideLane lane, UUID rideId, Values v, UUID actorId, Instant at) {
    rides.insertRide(
        RideParam.of(spaceId, eventId)
            .lane(lane.leg(), lane.kind())
            .ride(rideId)
            .arrival(v.arrivalPoint(), v.arrivalDay(), v.arrivalTime())
            .values(
                v.name(),
                v.meetingPoint(),
                v.departureDay(),
                v.departureTime(),
                v.capacity(),
                v.driverNote())
            .actor(actorId, at));
  }

  /** Makes the row of a driver's car (DEC-170) the first time someone is put in it. */
  public void ensureCarpool(UUID spaceId, UUID eventId, UUID driverId, UUID actorId, Instant at) {
    rides.ensureCarpool(
        RideParam.of(spaceId, eventId)
            .lane(RideLane.OUTBOUND, RideLane.VEHICLE)
            .ride(driverId)
            .name(driverId.toString())
            .actor(actorId, at));
  }

  /** Stores the vehicle's values and adds 1 to its version. */
  public void update(UUID spaceId, UUID eventId, UUID rideId, Values v, Instant at) {
    requireOne(
        rides.updateRide(
            RideParam.of(spaceId, eventId)
                .ride(rideId)
                .arrival(v.arrivalPoint(), v.arrivalDay(), v.arrivalTime())
                .values(
                    v.name(),
                    v.meetingPoint(),
                    v.departureDay(),
                    v.departureTime(),
                    v.capacity(),
                    v.driverNote())
                .at(at)));
  }

  public void sortOrder(UUID spaceId, UUID eventId, UUID rideId, int sortOrder, Instant at) {
    requireOne(
        rides.updateSortOrder(
            RideParam.of(spaceId, eventId).ride(rideId).sortOrder(sortOrder).at(at)));
  }

  /** Every participant with an assignment row in the vehicle, withdrawn participants included. */
  public List<UUID> memberIds(UUID spaceId, UUID eventId, UUID rideId) {
    return rides.findRideMemberIds(RideParam.of(spaceId, eventId).ride(rideId));
  }

  /** Removes the vehicle's assignment rows, then the vehicle. */
  public void delete(UUID spaceId, UUID eventId, UUID rideId) {
    RideParam param = RideParam.of(spaceId, eventId).ride(rideId);
    rides.deleteRideAssignments(param);
    requireOne(rides.deleteRide(param));
  }

  /**
   * Every participant of the event by name, then id, active or not, with their ride in {@code
   * lane}.
   */
  public List<RidePerson> people(UUID spaceId, UUID eventId, RideLane lane) {
    return rides.findPeople(RideParam.of(spaceId, eventId).lane(lane.leg(), lane.kind()));
  }

  /** Participants of the event among {@code participantIds}. Unknown ids have no row. */
  public List<RidePerson> people(
      UUID spaceId, UUID eventId, RideLane lane, List<UUID> participantIds) {
    if (participantIds.isEmpty()) {
      return List.of();
    }
    return rides.findPeople(
        RideParam.of(spaceId, eventId).lane(lane.leg(), lane.kind()).participants(participantIds));
  }

  /** One assignment row of the working copy. */
  public record Assignment(UUID participantId, String leg, String kind, UUID rideId) {

    public RideLane lane() {
      return RideLane.of(leg, kind);
    }
  }

  /**
   * Every assignment row of the event, withdrawn people included; {@code participantId} narrows it
   * to one person.
   */
  public List<Assignment> assignments(UUID spaceId, UUID eventId, UUID participantId) {
    return rides.findAssignments(RideParam.of(spaceId, eventId).participant(participantId));
  }

  /** Puts the participant in {@code rideId} of {@code lane}, or unassigns on a null ride. */
  public void assign(
      UUID spaceId,
      UUID eventId,
      RideLane lane,
      UUID participantId,
      UUID rideId,
      UUID actorId,
      Instant at) {
    RideParam param =
        RideParam.of(spaceId, eventId)
            .lane(lane.leg(), lane.kind())
            .participant(participantId)
            .ride(rideId)
            .actor(actorId, at);
    if (rideId == null) {
      rides.deleteAssignment(param);
    } else {
      rides.upsertAssignment(param);
    }
  }

  /** One history row. {@code actorId} is null only for a withdraw by the participant. */
  public void log(
      UUID spaceId,
      UUID eventId,
      RideLane lane,
      UUID participantId,
      UUID fromRideId,
      UUID toRideId,
      String cause,
      UUID actorId,
      Instant at) {
    rides.insertLog(
        RideParam.of(spaceId, eventId)
            .lane(lane.leg(), lane.kind())
            .participant(participantId)
            .log(UUID.randomUUID(), fromRideId, toRideId, cause)
            .actor(actorId, at));
  }

  public boolean published(UUID spaceId, UUID eventId) {
    return rides.existsPublication(RideParam.of(spaceId, eventId));
  }

  /**
   * The latest publication, or empty before the first one. Members withdrawn after that publication
   * are left out of the snapshot read back (DEC-084 §3, like rooms). A driver's car gets its name
   * here: the stored snapshot has only the driver's id (DEC-170).
   */
  public Optional<RidePublication> latestPublication(UUID spaceId, UUID eventId) {
    RidePublicationRow row = rides.findLatestPublication(RideParam.of(spaceId, eventId));
    if (row == null) {
      return Optional.empty();
    }
    RideSnapshot snapshot = json.readValue(row.snapshot(), RideSnapshot.class);
    Set<UUID> removed = statuses.withdrawnSince(spaceId, eventId, row.publishedAt());
    if (!removed.isEmpty()) {
      List<RideSnapshot.SnapshotRide> kept = new ArrayList<>();
      for (RideSnapshot.SnapshotRide ride : snapshot.rides()) {
        List<UUID> members = new ArrayList<>(ride.memberIds());
        members.removeIf(removed::contains);
        kept.add(ride.withMembers(members));
      }
      snapshot = new RideSnapshot(kept);
    }
    snapshot = withDriverNames(spaceId, eventId, snapshot);
    return Optional.of(
        new RidePublication(
            row.publicationId(),
            row.boardVersion(),
            row.publishedAt(),
            row.publishedByDisplayName(),
            snapshot));
  }

  private RideSnapshot withDriverNames(UUID spaceId, UUID eventId, RideSnapshot snapshot) {
    List<UUID> drivers =
        snapshot.rides().stream()
            .filter(RideSnapshot.SnapshotRide::byDriver)
            .map(RideSnapshot.SnapshotRide::rideId)
            .toList();
    if (drivers.isEmpty()) {
      return snapshot;
    }
    Map<UUID, String> names = new HashMap<>();
    for (RidePerson driver : people(spaceId, eventId, RideLane.DEFAULT, drivers)) {
      names.put(driver.participantId(), driver.carName());
    }
    return new RideSnapshot(
        snapshot.rides().stream()
            .map(
                ride ->
                    names.containsKey(ride.rideId()) && ride.byDriver()
                        ? ride.withName(names.get(ride.rideId()))
                        : ride)
            .toList());
  }

  public void insertPublication(
      UUID spaceId,
      UUID eventId,
      UUID publicationId,
      long boardVersion,
      RideSnapshot snapshot,
      UUID actorId,
      Instant at) {
    rides.insertPublication(
        RideParam.of(spaceId, eventId)
            .publication(publicationId, boardVersion, json.writeValueAsString(snapshot))
            .actor(actorId, at));
  }

  private static void requireOne(int rows) {
    if (rows != 1) {
      throw new IllegalStateException("locked ride row changed");
    }
  }
}
