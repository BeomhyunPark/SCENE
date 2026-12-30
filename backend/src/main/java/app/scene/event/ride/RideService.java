package app.scene.event.ride;

import static app.scene.common.web.RequestBodies.field;
import static app.scene.common.web.RequestBodies.flag;
import static app.scene.common.web.RequestBodies.invalid;
import static app.scene.common.web.RequestBodies.requiredBoardVersion;
import static app.scene.common.web.RequestBodies.requiredName;
import static app.scene.common.web.RequestBodies.requiredVersion;
import static app.scene.common.web.RequestBodies.uuidList;

import app.scene.common.audit.AuditActions;
import app.scene.common.audit.AuditLogRepository;
import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.permission.Permission;
import app.scene.common.permission.PermissionEvaluator;
import app.scene.common.web.RequestBodies;
import app.scene.event.feed.FeedArea;
import app.scene.event.feed.ParticipantFeedVersions;
import app.scene.event.group.ActiveParticipant;
import app.scene.event.group.GroupRepository;
import app.scene.event.group.Publication;
import app.scene.event.group.Snapshot;
import app.scene.event.lifecycle.EventAccessGate;
import app.scene.event.lifecycle.EventDays;
import app.scene.event.lifecycle.EventLocation;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.lifecycle.EventRow;
import app.scene.event.notification.NotificationDraft;
import app.scene.event.notification.Notifications;
import app.scene.event.ride.RideSnapshot.SnapshotRide;
import app.scene.event.ride.RideViews.Assigned;
import app.scene.event.ride.RideViews.Board;
import app.scene.event.ride.RideViews.BoardDay;
import app.scene.event.ride.RideViews.BoardGroup;
import app.scene.event.ride.RideViews.BoardPerson;
import app.scene.event.ride.RideViews.BoardRide;
import app.scene.event.ride.RideViews.BoardVersion;
import app.scene.event.ride.RideViews.Gender;
import app.scene.event.ride.RideViews.GroupRef;
import app.scene.event.ride.RideViews.PublicationSummary;
import app.scene.event.ride.RideViews.PublishResult;
import app.scene.event.ride.RideViews.RideDeleted;
import app.scene.event.ride.RideViews.RideState;
import app.scene.event.ride.RideViews.RideWritten;
import app.scene.event.ride.RideViews.Transport;
import app.scene.event.ride.RideViews.Warning;
import app.scene.event.ride.RideViews.Withdrawn;
import app.scene.space.EventUserPermissionRepository;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Vehicle working copy and publication (#961, DEC-118, api.md "차량"). The same shape as rooms
 * (DEC-085) without gender, lodging, review or auto assignment. The board read needs effective
 * {@code RIDE_WRITE} or an active space owner or admin; every write and the publication need
 * effective {@code RIDE_WRITE}. Writes run 404 → 403 → 400 → 409 state → 404 target → 409 version
 * or conflict → 409 rule → result, and lock the event row.
 *
 * <p>카풀 (DEC-170): the cars of participants who drive and offer seats are rides of the default
 * lane, read from their answers. People are put in and taken out like in any vehicle; the car
 * itself is not edited here, and when the driver stops offering seats its riders have no ride
 * again.
 *
 * <p>Capacity is never blocked; it comes back as a warning. Anyone active can ride; "차량 필요" only
 * decides who counts as unassigned. A publication writes audit {@code RIDES_PUBLISHED}, raises
 * {@code participant_feed_versions.rides} and makes {@code RIDE_PUBLISHED} notifications in the
 * same transaction. Unlike rooms, vehicles show before check-in (DEC-118 §9).
 *
 * <p>Flights (DEC-134) are rides of kind {@code FLIGHT}. The board has lanes ({@link RideLane}):
 * direction × kind, one ride per person and lane. The board read, the assignment changes and the
 * order are of one lane; the publication, its counts and its diff cover every lane. A request
 * without {@code leg}/{@code kind} is the default lane (갈 때 · 차량), so a vehicle-only event works
 * exactly as before.
 */
@Service
public class RideService {

  public static final int NAME_MAX = 50;
  public static final int MEETING_POINT_MAX = 100;
  public static final int DRIVER_NOTE_MAX = 200;
  public static final int CAPACITY_MAX = 100;

  /** A group flight booking (DEC-134). */
  public static final int FLIGHT_CAPACITY_MAX = 500;

  public static final int RIDES_MAX = 100;
  public static final int CHANGES_MAX = 200;

  static final String RIDE_PUBLISHED = "RIDE_PUBLISHED";
  static final String TARGET_RIDE = "RIDE";

  private static final DateTimeFormatter HH_MM = DateTimeFormatter.ofPattern("HH:mm");
  private static final String[] WEEKDAYS = {"월", "화", "수", "목", "금", "토", "일"};

  private final EventAccessGate gate;
  private final EventRepository events;
  private final RideRepository rides;
  private final GroupRepository groups;
  private final EventUserPermissionRepository permissions;
  private final AuditLogRepository auditLogs;
  private final ParticipantFeedVersions feedVersions;
  private final Notifications notifications;
  private final JsonMapper json;
  private final Clock clock;

  public RideService(
      EventAccessGate gate,
      EventRepository events,
      RideRepository rides,
      GroupRepository groups,
      EventUserPermissionRepository permissions,
      AuditLogRepository auditLogs,
      ParticipantFeedVersions feedVersions,
      Notifications notifications,
      JsonMapper json,
      Clock clock) {
    this.gate = gate;
    this.events = events;
    this.rides = rides;
    this.groups = groups;
    this.permissions = permissions;
    this.auditLogs = auditLogs;
    this.feedVersions = feedVersions;
    this.notifications = notifications;
    this.json = json;
    this.clock = clock;
  }

  // ---- read ----

  @Transactional(readOnly = true)
  public Board board(UUID actorId, UUID eventId, String legValue, String kindValue) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!allows(opened, actorId, Permission.RIDE_WRITE) && !opened.membership().seesEveryEvent()) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    RideLane lane = lane(legValue, kindValue);
    UUID spaceId = opened.location().spaceId();
    EventRow event =
        events
            .find(spaceId, eventId)
            .orElseThrow(() -> new SceneException(ErrorCode.RESOURCE_NOT_FOUND));
    List<RideRow> all = rides.rides(spaceId, eventId);
    List<RideRow> list = all.stream().filter(ride -> ride.lane().equals(lane)).toList();
    List<RidePerson> people = rides.people(spaceId, eventId, lane);
    List<RidePerson> active = people.stream().filter(RidePerson::submitted).toList();
    Whole whole = whole(spaceId, eventId, all, active, lane);
    Optional<RidePublication> latest = rides.latestPublication(spaceId, eventId);
    RideSnapshot snapshot = latest.map(RidePublication::snapshot).orElse(RideSnapshot.EMPTY);
    Map<UUID, SnapshotRide> placements = snapshot.placements(lane);

    Optional<Publication> groupPublication = groups.latestPublication(spaceId, eventId);
    Map<UUID, Snapshot.Placement> groupPlacements =
        groupPublication.map(p -> p.snapshot().placements()).orElse(Map.of());
    Map<UUID, UUID> draftGroups = new HashMap<>();
    List<BoardGroup> draftBoardGroups = new ArrayList<>();
    if (allows(opened, actorId, Permission.GROUP_WRITE)) {
      groups
          .groups(spaceId, eventId)
          .forEach(g -> draftBoardGroups.add(new BoardGroup(g.groupId(), g.name(), g.sortOrder())));
      for (ActiveParticipant participant : groups.active(spaceId, eventId)) {
        if (participant.groupId() != null) {
          draftGroups.put(participant.participantId(), participant.groupId());
        }
      }
    }
    boolean transportAsked = false;
    List<BoardPerson> participants = new ArrayList<>();
    for (RidePerson person : active) {
      transportAsked |= person.transportAsked();
      Snapshot.Placement group = groupPlacements.get(person.participantId());
      SnapshotRide published = placements.get(person.participantId());
      participants.add(
          new BoardPerson(
              person.participantId(),
              person.applicationId(),
              person.name(),
              person.cohort(),
              person.transportOptionId() == null
                  ? null
                  : new Transport(person.transportOptionId(), person.transportLabel()),
              person.genderOptionId() == null
                  ? null
                  : new Gender(person.genderOptionId(), person.genderLabel()),
              person.wantsRide(),
              person.wantsCarpool(),
              person.carpoolArea(),
              group == null ? null : new GroupRef(group.group().groupId(), group.group().name()),
              draftGroups.get(person.participantId()),
              person.rideId(),
              published == null ? null : published.rideId()));
    }
    if (active.isEmpty()) {
      transportAsked = people.stream().anyMatch(RidePerson::transportAsked);
    }
    List<Withdrawn> withdrawn = new ArrayList<>();
    for (RidePerson person : people) {
      if (!person.submitted() && person.rideId() != null) {
        withdrawn.add(new Withdrawn(person.participantId(), person.name(), person.rideId()));
      }
    }
    Counts counts = whole.counts();
    Diff diff = Diff.of(whole, snapshot);
    PublicationSummary publication =
        new PublicationSummary(
            latest.map(RidePublication::publishedAt).orElse(null),
            latest.map(RidePublication::publishedByDisplayName).orElse(null),
            latest.map(RidePublication::boardVersion).orElse(null),
            active.size(),
            counts.eligible(),
            counts.assigned(),
            counts.unassigned(),
            diff.changedParticipants(),
            diff.rideChanges(),
            diff.any());
    List<BoardGroup> boardGroups = new ArrayList<>();
    groupPublication.ifPresent(
        p ->
            p.snapshot()
                .groups()
                .forEach(
                    g -> boardGroups.add(new BoardGroup(g.groupId(), g.name(), g.sortOrder()))));
    List<RideViews.BoardLane> lanes = new ArrayList<>();
    for (RideLane used : whole.lanesInUse()) {
      Counts laneCounts = whole.counts(used);
      lanes.add(
          new RideViews.BoardLane(
              used.leg(),
              used.kind(),
              (int) all.stream().filter(ride -> ride.lane().equals(used)).count(),
              laneCounts.eligible(),
              laneCounts.assigned(),
              laneCounts.unassigned()));
    }
    return new Board(
        event.lifecycleStatus(),
        rides.boardVersion(spaceId, eventId),
        transportAsked,
        boardRides(list, whole.memberCounts()),
        participants,
        withdrawn,
        publication,
        boardGroups,
        draftBoardGroups,
        days(event),
        lane.leg(),
        lane.kind(),
        lanes);
  }

  // ---- vehicles ----

  @Transactional
  public RideWritten create(UUID actorId, UUID eventId, JsonNode body) {
    UUID spaceId = openForWrite(actorId, eventId);
    if (body == null || !body.isObject()) {
      throw invalid("name");
    }
    RideLane lane = lane(body);
    String name = requiredName(body.get("name"), NAME_MAX);
    String point = text(body.get("meetingPoint"), MEETING_POINT_MAX, "meetingPoint");
    LocalTime time = clock(body.get("departureTime"), "departureTime");
    if (!lane.flight()) {
      rejectArrival(body);
    }
    String arrivalPoint = text(body.get("arrivalPoint"), MEETING_POINT_MAX, "arrivalPoint");
    LocalTime arrivalTime = clock(body.get("arrivalTime"), "arrivalTime");
    Integer capacity = capacity(body.get("capacity"), lane);
    String note = text(body.get("driverNote"), DRIVER_NOTE_MAX, "driverNote");
    // The day's range is the event period, read under the lock.
    EventRow event = lockWritable(spaceId, eventId);
    RideRepository.Values values =
        new RideRepository.Values(
            name,
            point,
            day(body.get("departureDay"), event, "departureDay", 0),
            time,
            arrivalPoint,
            day(body.get("arrivalDay"), event, "arrivalDay", 1),
            arrivalTime,
            capacity,
            note);

    if (rides.rides(spaceId, eventId).stream().filter(ride -> !ride.carpool()).count()
        >= RIDES_MAX) {
      throw new SceneException(ErrorCode.CONFLICT, Map.of("reason", "RIDE_LIMIT"));
    }
    if (rides.nameTaken(spaceId, eventId, lane.leg(), values.name(), null)) {
      throw new SceneException(ErrorCode.CONFLICT);
    }
    Instant now = now();
    UUID rideId = UUID.randomUUID();
    rides.insert(spaceId, eventId, lane, rideId, values, actorId, now);
    long boardVersion = rides.bumpBoardVersion(spaceId, eventId, now);
    return new RideWritten(boardRide(spaceId, eventId, rideId), boardVersion);
  }

  /**
   * Changes the given fields; a key left out keeps its value and {@code null} clears it ({@code
   * name} cannot be cleared). The same values change nothing. The lane ({@code leg}, {@code kind})
   * cannot change: a different value is {@code 400}.
   */
  @Transactional
  public RideWritten update(UUID actorId, UUID eventId, UUID rideId, JsonNode body) {
    UUID spaceId = openForWrite(actorId, eventId);
    if (body == null || !body.isObject()) {
      throw invalid("expectedVersion");
    }
    String legValue = laneValue(body.get("leg"), "leg", RideLane::validLeg);
    String kindValue = laneValue(body.get("kind"), "kind", RideLane::validKind);
    String name = body.has("name") ? requiredName(body.get("name"), NAME_MAX) : null;
    String point =
        body.has("meetingPoint")
            ? text(body.get("meetingPoint"), MEETING_POINT_MAX, "meetingPoint")
            : null;
    LocalTime time =
        body.has("departureTime") ? clock(body.get("departureTime"), "departureTime") : null;
    String arrivalPoint =
        body.has("arrivalPoint")
            ? text(body.get("arrivalPoint"), MEETING_POINT_MAX, "arrivalPoint")
            : null;
    LocalTime arrivalTime =
        body.has("arrivalTime") ? clock(body.get("arrivalTime"), "arrivalTime") : null;
    Integer capacity =
        body.has("capacity") ? capacity(body.get("capacity"), new RideLane(null, null)) : null;
    String note =
        body.has("driverNote") ? text(body.get("driverNote"), DRIVER_NOTE_MAX, "driverNote") : null;
    int expectedVersion = requiredVersion(body.get("expectedVersion"));
    EventRow event = lockWritable(spaceId, eventId);
    Integer day =
        body.has("departureDay") ? day(body.get("departureDay"), event, "departureDay", 0) : null;
    Integer arrivalDay =
        body.has("arrivalDay") ? day(body.get("arrivalDay"), event, "arrivalDay", 1) : null;

    RideRow ride = target(spaceId, eventId, rideId);
    RideLane lane = ride.lane();
    if (legValue != null && !legValue.equals(lane.leg())) {
      throw invalid("leg");
    }
    if (kindValue != null && !kindValue.equals(lane.kind())) {
      throw invalid("kind");
    }
    if (!lane.flight()) {
      rejectArrival(body);
    }
    if (capacity != null && capacity > capacityMax(lane)) {
      throw invalid("capacity");
    }
    requireVersion(ride, expectedVersion);
    RideRepository.Values next =
        new RideRepository.Values(
            name == null ? ride.name() : name,
            body.has("meetingPoint") ? point : ride.meetingPoint(),
            body.has("departureDay") ? day : ride.departureDay(),
            body.has("departureTime") ? time : ride.departureTime(),
            body.has("arrivalPoint") ? arrivalPoint : ride.arrivalPoint(),
            body.has("arrivalDay") ? arrivalDay : ride.arrivalDay(),
            body.has("arrivalTime") ? arrivalTime : ride.arrivalTime(),
            body.has("capacity") ? capacity : ride.capacity(),
            body.has("driverNote") ? note : ride.driverNote());
    if (next.equals(values(ride))) {
      return new RideWritten(
          boardRide(spaceId, eventId, rideId), rides.boardVersion(spaceId, eventId));
    }
    if (!next.name().equals(ride.name())
        && rides.nameTaken(spaceId, eventId, lane.leg(), next.name(), rideId)) {
      throw new SceneException(ErrorCode.CONFLICT);
    }
    Instant now = now();
    rides.update(spaceId, eventId, rideId, next, now);
    long boardVersion = rides.bumpBoardVersion(spaceId, eventId, now);
    return new RideWritten(boardRide(spaceId, eventId, rideId), boardVersion);
  }

  /** Deletes the vehicle; its riders become unassigned with a {@code RIDE_DELETED} row each. */
  @Transactional
  public RideDeleted delete(UUID actorId, UUID eventId, UUID rideId, String expectedVersion) {
    UUID spaceId = openForWrite(actorId, eventId);
    int expected = requiredVersion(expectedVersion);
    lockWritable(spaceId, eventId);

    RideRow ride = target(spaceId, eventId, rideId);
    requireVersion(ride, expected);
    Instant now = now();
    List<UUID> members = rides.memberIds(spaceId, eventId, rideId);
    for (UUID participantId : members) {
      rides.log(
          spaceId,
          eventId,
          ride.lane(),
          participantId,
          rideId,
          null,
          RideRepository.RIDE_DELETED,
          actorId,
          now);
    }
    rides.delete(spaceId, eventId, rideId);
    long boardVersion = rides.bumpBoardVersion(spaceId, eventId, now);
    return new RideDeleted(members.size(), boardVersion);
  }

  @Transactional
  public BoardVersion reorder(UUID actorId, UUID eventId, JsonNode body) {
    UUID spaceId = openForWrite(actorId, eventId);
    List<UUID> order = uuidList(field(body, "rideIds"), "rideIds");
    RideLane lane = lane(body);
    lockWritable(spaceId, eventId);

    List<RideRow> current =
        rides.rides(spaceId, eventId, lane).stream().filter(ride -> !ride.carpool()).toList();
    Set<UUID> known = new HashSet<>();
    for (RideRow ride : current) {
      known.add(ride.rideId());
    }
    if (order.size() != current.size()
        || new HashSet<>(order).size() != order.size()
        || !known.containsAll(order)) {
      throw new SceneException(ErrorCode.CONFLICT);
    }
    boolean same = true;
    for (int i = 0; i < order.size(); i++) {
      if (!order.get(i).equals(current.get(i).rideId()) || current.get(i).sortOrder() != i) {
        same = false;
        break;
      }
    }
    if (same) {
      return new BoardVersion(rides.boardVersion(spaceId, eventId));
    }
    Instant now = now();
    for (int i = 0; i < order.size(); i++) {
      rides.sortOrder(spaceId, eventId, order.get(i), i, now);
    }
    return new BoardVersion(rides.bumpBoardVersion(spaceId, eventId, now));
  }

  // ---- assignments ----

  /**
   * Puts in, moves and takes out several people in one transaction. Either every change is stored
   * or none. Form (400) → unknown vehicle or participant (404) → conflict (409 {@code
   * CONCURRENT_MODIFICATION}) → not active (409 {@code INVALID_STATE_TRANSITION}) → more people
   * than seats (409 {@code CONFLICT}, reason {@code OVER_CAPACITY}, DEC-166).
   */
  @Transactional
  public Assigned assign(UUID actorId, UUID eventId, JsonNode body) {
    UUID spaceId = openForWrite(actorId, eventId);
    List<Change> changes = changes(body);
    RideLane lane = lane(body);
    lockWritable(spaceId, eventId);

    List<UUID> ids = new ArrayList<>();
    for (Change change : changes) {
      ids.add(change.participantId());
    }
    Map<UUID, RidePerson> current = new HashMap<>();
    for (RidePerson person : rides.people(spaceId, eventId, lane, ids)) {
      current.put(person.participantId(), person);
    }
    if (current.size() != ids.size()) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    // A ride of another lane is not on this board: the same 404 as a deleted one.
    List<RideRow> list = rides.rides(spaceId, eventId, lane);
    Set<UUID> known = new HashSet<>();
    Set<UUID> carpools = new HashSet<>();
    for (RideRow ride : list) {
      known.add(ride.rideId());
      if (ride.carpool()) {
        carpools.add(ride.rideId());
      }
    }
    for (Change change : changes) {
      if (change.toRideId() != null && !known.contains(change.toRideId())) {
        throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
      }
      // A carpool's id is its driver's (DEC-170): the driver is not a passenger.
      if (change.participantId().equals(change.toRideId())) {
        throw invalid("changes");
      }
    }

    List<Map<String, Object>> conflicts = new ArrayList<>();
    List<Change> moves = new ArrayList<>();
    int alreadyApplied = 0;
    for (Change change : changes) {
      UUID currentRideId = current.get(change.participantId()).rideId();
      if (Objects.equals(currentRideId, change.toRideId())) {
        alreadyApplied++;
      } else if (Objects.equals(currentRideId, change.fromRideId())) {
        moves.add(change);
      } else {
        Map<String, Object> conflict = new LinkedHashMap<>();
        conflict.put("participantId", change.participantId().toString());
        conflict.put("currentRideId", currentRideId == null ? null : currentRideId.toString());
        conflicts.add(conflict);
      }
    }
    if (!conflicts.isEmpty()) {
      Map<String, Object> details = new LinkedHashMap<>();
      details.put("conflicts", conflicts);
      details.put("boardVersion", rides.boardVersion(spaceId, eventId));
      throw new SceneException(ErrorCode.CONCURRENT_MODIFICATION, details);
    }
    List<String> notActive = new ArrayList<>();
    for (Change change : moves) {
      if (change.toRideId() != null && !current.get(change.participantId()).submitted()) {
        notActive.add(change.participantId().toString());
      }
    }
    if (!notActive.isEmpty()) {
      Map<String, Object> details = new LinkedHashMap<>();
      details.put("reason", "APPLICATION_NOT_SUBMITTED");
      details.put("participantIds", notActive);
      throw new SceneException(ErrorCode.INVALID_STATE_TRANSITION, details);
    }
    if (moves.isEmpty()) {
      return new Assigned(0, alreadyApplied, rides.boardVersion(spaceId, eventId), List.of());
    }
    requireSeats(list, laneCounts(submitted(spaceId, eventId, lane)), moves, current);
    Instant at = now();
    Set<UUID> touched = new HashSet<>();
    for (Change change : moves) {
      UUID before = current.get(change.participantId()).rideId();
      if (change.toRideId() != null && carpools.contains(change.toRideId())) {
        rides.ensureCarpool(spaceId, eventId, change.toRideId(), actorId, at);
      }
      rides.assign(spaceId, eventId, lane, change.participantId(), change.toRideId(), actorId, at);
      rides.log(
          spaceId,
          eventId,
          lane,
          change.participantId(),
          before,
          change.toRideId(),
          RideRepository.MOVE,
          actorId,
          at);
      if (before != null) {
        touched.add(before);
      }
      if (change.toRideId() != null) {
        touched.add(change.toRideId());
      }
    }
    long boardVersion = rides.bumpBoardVersion(spaceId, eventId, at);
    List<RidePerson> active = submitted(spaceId, eventId, lane);
    List<RideState> states = new ArrayList<>();
    for (BoardRide ride : boardRides(list, laneCounts(active))) {
      if (touched.contains(ride.rideId())) {
        states.add(new RideState(ride.rideId(), ride.memberCount(), ride.warnings()));
      }
    }
    return new Assigned(moves.size(), alreadyApplied, boardVersion, states);
  }

  private List<RidePerson> submitted(UUID spaceId, UUID eventId, RideLane lane) {
    return rides.people(spaceId, eventId, lane).stream().filter(RidePerson::submitted).toList();
  }

  /**
   * No ride may end with more active people than its capacity because of these moves. People
   * leaving in the same request free their seats, and a ride already over (its capacity was
   * lowered) can still lose people or swap one for one. The event row is locked, so two requests
   * cannot take the same last seat.
   */
  private static void requireSeats(
      List<RideRow> list,
      Map<UUID, Long> before,
      List<Change> moves,
      Map<UUID, RidePerson> current) {
    Map<UUID, Long> after = new HashMap<>(before);
    for (Change change : moves) {
      RidePerson person = current.get(change.participantId());
      if (person.rideId() != null && person.submitted()) {
        after.merge(person.rideId(), -1L, Long::sum);
      }
      if (change.toRideId() != null) {
        after.merge(change.toRideId(), 1L, Long::sum);
      }
    }
    for (RideRow ride : list) {
      long was = before.getOrDefault(ride.rideId(), 0L);
      long count = after.getOrDefault(ride.rideId(), 0L);
      if (ride.capacity() != null && count > ride.capacity() && count > was) {
        Map<String, Object> details = new LinkedHashMap<>();
        details.put("reason", Warning.OVER_CAPACITY);
        details.put("rideId", ride.rideId().toString());
        details.put("capacity", ride.capacity());
        details.put("memberCount", was);
        throw new SceneException(ErrorCode.CONFLICT, details);
      }
    }
  }

  // ---- publication ----

  /**
   * Publishes the working copy. After the event state: a different {@code boardVersion} is 409; a
   * working copy equal to the latest publication is {@code ALREADY_PUBLISHED} and writes nothing;
   * people who want a ride and have none need {@code confirmUnassigned}.
   */
  @Transactional
  public PublishResult publish(UUID actorId, UUID eventId, JsonNode body) {
    UUID spaceId = openForWrite(actorId, eventId);
    long expected = requiredBoardVersion(field(body, "expectedBoardVersion"));
    boolean confirmUnassigned = flag(field(body, "confirmUnassigned"), "confirmUnassigned");
    JsonNode notifyNode = field(body, "notify");
    boolean notify = notifyNode == null || notifyNode.isNull() || flag(notifyNode, "notify");
    EventRow event = lockWritable(spaceId, eventId);

    long boardVersion = rides.boardVersion(spaceId, eventId);
    if (boardVersion != expected) {
      throw new SceneException(
          ErrorCode.CONCURRENT_MODIFICATION, Map.of("boardVersion", boardVersion));
    }
    List<RideRow> list = rides.rides(spaceId, eventId);
    List<RidePerson> active =
        rides.people(spaceId, eventId, RideLane.DEFAULT).stream()
            .filter(RidePerson::submitted)
            .toList();
    Whole whole = whole(spaceId, eventId, list, active, RideLane.DEFAULT);
    Optional<RidePublication> latest = rides.latestPublication(spaceId, eventId);
    RideSnapshot before = latest.map(RidePublication::snapshot).orElse(RideSnapshot.EMPTY);
    Diff diff = Diff.of(whole, before);
    Counts counts = whole.counts();
    if (latest.isPresent() && !diff.any()) {
      RidePublication last = latest.get();
      return new PublishResult(
          PublishResult.ALREADY_PUBLISHED,
          last.publicationId(),
          last.publishedAt(),
          boardVersion,
          counts.assigned(),
          counts.unassigned(),
          0,
          ridesWithWarnings(list, whole.memberCounts()),
          0);
    }
    if (counts.unassigned() > 0 && !confirmUnassigned) {
      throw new SceneException(
          ErrorCode.CONFIRMATION_REQUIRED, Map.of("unassignedCount", counts.unassigned()));
    }

    Map<UUID, List<UUID>> members = whole.members();
    List<SnapshotRide> snapshotRides = new ArrayList<>();
    for (RideRow ride : whole.shownRides()) {
      snapshotRides.add(
          new SnapshotRide(
              ride.rideId(),
              ride.leg(),
              ride.carpool() ? RideSnapshot.CARPOOL_NAME : ride.name(),
              ride.meetingPoint(),
              ride.departureDay(),
              hhmm(ride.departureTime()),
              ride.capacity(),
              ride.sortOrder(),
              members.getOrDefault(ride.rideId(), List.of()),
              ride.kind(),
              ride.arrivalPoint(),
              ride.arrivalDay(),
              hhmm(ride.arrivalTime()),
              ride.carpool() ? true : null));
    }
    RideSnapshot next = new RideSnapshot(snapshotRides);
    Instant now = now();
    UUID publicationId = UUID.randomUUID();
    rides.insertPublication(spaceId, eventId, publicationId, boardVersion, next, actorId, now);
    feedVersions.bump(spaceId, eventId, FeedArea.RIDES);
    long notified =
        notify
            ? notifyParticipants(spaceId, eventId, event, active, latest.isPresent(), before, next)
            : 0;
    long warned = ridesWithWarnings(list, whole.memberCounts());
    Map<String, Object> detail = new LinkedHashMap<>();
    detail.put("publicationId", publicationId.toString());
    detail.put("boardVersion", boardVersion);
    detail.put("assignedCount", counts.assigned());
    detail.put("unassignedCount", counts.unassigned());
    detail.put("changedParticipantCount", diff.changedParticipants());
    detail.put("ridesWithWarnings", warned);
    detail.put("notify", notify);
    detail.put("notifiedCount", notified);
    auditLogs.save(
        spaceId,
        eventId,
        actorId,
        AuditActions.RIDES_PUBLISHED,
        json.writeValueAsString(detail),
        now);
    return new PublishResult(
        PublishResult.PUBLISHED,
        publicationId,
        now,
        boardVersion,
        counts.assigned(),
        counts.unassigned(),
        diff.changedParticipants(),
        warned,
        notified);
  }

  /**
   * {@code RIDE_PUBLISHED} (api.md "차량"). The first publication tells everyone with a ride; later
   * ones tell people whose ride changed in some lane and people whose ride got another name, place
   * or time. Texts carry the reader's own rides only. Check-in does not matter. One notification
   * per person: when one lane changed it names that ride, when several changed it says so in one
   * line (DEC-134).
   */
  private long notifyParticipants(
      UUID spaceId,
      UUID eventId,
      EventRow event,
      List<RidePerson> active,
      boolean republish,
      RideSnapshot before,
      RideSnapshot next) {
    Map<RideLane, Map<UUID, SnapshotRide>> was = new HashMap<>();
    Map<RideLane, Map<UUID, SnapshotRide>> now = new HashMap<>();
    for (RideLane lane : RideLane.ORDER) {
      was.put(lane, before.placements(lane));
      now.put(lane, next.placements(lane));
    }
    Map<NotificationDraft, List<UUID>> drafts = new LinkedHashMap<>();
    for (RidePerson person : active) {
      UUID id = person.participantId();
      NotificationDraft draft =
          republish ? changed(id, event, was, now) : first(next.ridesOf(id), event);
      if (draft != null) {
        drafts.computeIfAbsent(draft, d -> new ArrayList<>()).add(id);
      }
    }
    long made = 0;
    for (Map.Entry<NotificationDraft, List<UUID>> entry : drafts.entrySet()) {
      made += notifications.toParticipants(spaceId, eventId, entry.getValue(), entry.getKey());
    }
    return made;
  }

  private static NotificationDraft first(List<SnapshotRide> mine, EventRow event) {
    if (mine.isEmpty()) {
      return null;
    }
    if (mine.size() == 1) {
      return draft(mine.get(0), event, word(mine) + "이 정해졌어요");
    }
    return new NotificationDraft(
        RIDE_PUBLISHED, TARGET_RIDE, null, word(mine) + "이 정해졌어요", HOME, false);
  }

  private static NotificationDraft changed(
      UUID id,
      EventRow event,
      Map<RideLane, Map<UUID, SnapshotRide>> was,
      Map<RideLane, Map<UUID, SnapshotRide>> now) {
    List<NotificationDraft> one = new ArrayList<>();
    List<SnapshotRide> touched = new ArrayList<>();
    for (RideLane lane : RideLane.ORDER) {
      SnapshotRide from = was.get(lane).get(id);
      SnapshotRide to = now.get(lane).get(id);
      String w = word(lane);
      if (!Objects.equals(rideId(from), rideId(to))) {
        touched.add(to == null ? from : to);
        one.add(
            to == null
                ? new NotificationDraft(
                    RIDE_PUBLISHED, TARGET_RIDE, null, w + " 배정이 바뀌었어요", HOME, false)
                : draft(to, event, w + "이 바뀌었어요"));
      } else if (to != null && !summary(to, event).equals(summary(from, event))) {
        touched.add(to);
        one.add(draft(to, event, w + " 정보가 바뀌었어요"));
      }
    }
    if (one.isEmpty()) {
      return null;
    }
    if (one.size() == 1) {
      return one.get(0);
    }
    return new NotificationDraft(
        RIDE_PUBLISHED, TARGET_RIDE, null, word(touched) + " 배정이 바뀌었어요", HOME, false);
  }

  private static final String HOME = "홈에서 확인해 주세요";

  /** 차량, 항공편, or 차량·항공편 for rides of both kinds. */
  private static String word(List<SnapshotRide> rides) {
    boolean flight = rides.stream().anyMatch(ride -> ride.lane().flight());
    boolean vehicle = rides.stream().anyMatch(ride -> !ride.lane().flight());
    return flight && vehicle ? "차량·항공편" : flight ? "항공편" : "차량";
  }

  private static String word(RideLane lane) {
    return lane.flight() ? "항공편" : "차량";
  }

  private static NotificationDraft draft(SnapshotRide ride, EventRow event, String title) {
    return new NotificationDraft(
        RIDE_PUBLISHED, TARGET_RIDE, ride.rideId(), title, summary(ride, event), false);
  }

  /**
   * {@code 1호차 · 교회 앞 · 1월 22일 (금) 07:30}; a flight {@code KE689 · ICN → PNH · 3월 2일 (화) 10:30 · 도착
   * 13:20} (the arrival date only when it is another day). Times are as written, each in its
   * airport's zone. Parts that are not set are left out.
   */
  static String summary(SnapshotRide ride, EventRow event) {
    List<String> parts = new ArrayList<>();
    // A notification stays when the driver is deleted, so it does not name them (DEC-170).
    parts.add(ride.byDriver() ? RideSnapshot.CARPOOL_NAME : ride.name());
    String place = ride.meetingPoint();
    if (ride.lane().flight() && ride.arrivalPoint() != null) {
      place = (place == null ? "" : place + " ") + "→ " + ride.arrivalPoint();
    }
    if (place != null) {
      parts.add(place);
    }
    String when = departure(departureDate(event, ride.departureDay()), ride.departureTime());
    if (when != null) {
      parts.add(when);
    }
    if (ride.lane().flight()) {
      Integer day =
          Objects.equals(ride.arrivalDay(), ride.departureDay()) ? null : ride.arrivalDay();
      String arrival = departure(departureDate(event, day), ride.arrivalTime());
      if (arrival != null) {
        parts.add("도착 " + arrival);
      }
    }
    return String.join(" · ", parts);
  }

  private static String departure(LocalDate date, String time) {
    String day =
        date == null
            ? null
            : date.getMonthValue()
                + "월 "
                + date.getDayOfMonth()
                + "일 ("
                + WEEKDAYS[date.getDayOfWeek().getValue() - 1]
                + ")";
    if (day == null) {
      return time;
    }
    return time == null ? day : day + " " + time;
  }

  /** The date of {@code day} counted from the event's first day, or null. */
  static LocalDate departureDate(EventRow event, Integer day) {
    if (day == null || event == null || event.startDate() == null) {
      return null;
    }
    return event.days().date(day);
  }

  private static UUID rideId(SnapshotRide ride) {
    return ride == null ? null : ride.rideId();
  }

  // ---- withdraw (DEC-084) ----

  /** The vehicle assignment a withdraw removed. */
  public record RemovedRide(UUID rideId, String name) {}

  /**
   * Removes the working-copy vehicle of a participant whose application is being withdrawn, with a
   * {@code WITHDRAWN} history row, and moves the board version. When the person is in the latest
   * publication, the participants' {@code rides} value moves too. The caller holds the event row
   * lock and checked state and permission. {@code actorId} is null for a withdraw by the
   * participant.
   */
  @Transactional
  public Optional<RemovedRide> removeWithdrawn(
      UUID spaceId, UUID eventId, UUID participantId, UUID actorId, Instant at) {
    boolean published =
        rides
            .latestPublication(spaceId, eventId)
            .map(p -> p.snapshot().contains(participantId))
            .orElse(false);
    if (published) {
      feedVersions.bump(spaceId, eventId, FeedArea.RIDES);
    }
    List<RideRepository.Assignment> rows =
        new ArrayList<>(rides.assignments(spaceId, eventId, participantId));
    if (rows.isEmpty()) {
      return Optional.empty();
    }
    rows.sort(Comparator.comparingInt(row -> row.lane().rank()));
    for (RideRepository.Assignment row : rows) {
      rides.log(
          spaceId,
          eventId,
          row.lane(),
          participantId,
          row.rideId(),
          null,
          RideRepository.WITHDRAWN,
          actorId,
          at);
      rides.assign(spaceId, eventId, row.lane(), participantId, null, actorId, at);
    }
    rides.bumpBoardVersion(spaceId, eventId, at);
    // Empty when it was the car of a driver who no longer offers seats (DEC-170).
    UUID rideId = rows.get(0).rideId();
    return rides.find(spaceId, eventId, rideId).map(ride -> new RemovedRide(rideId, ride.name()));
  }

  /**
   * Takes a participant out of the working-copy vehicles, both ways, because their edited
   * application now says 자차 (DEC-169), with an {@code ANSWER_CHANGED} history row each. Flights
   * stay: everyone flies. The publication stays until an operator publishes again. The caller holds
   * the event row lock. {@code actorId} is null for the participant's own edit.
   */
  @Transactional
  public void removeOwnCar(
      UUID spaceId, UUID eventId, UUID participantId, UUID actorId, Instant at) {
    boolean removed = false;
    for (RideRepository.Assignment row : rides.assignments(spaceId, eventId, participantId)) {
      RideLane lane = row.lane();
      if (lane.flight()) {
        continue;
      }
      rides.log(
          spaceId,
          eventId,
          lane,
          participantId,
          row.rideId(),
          null,
          RideRepository.ANSWER_CHANGED,
          actorId,
          at);
      rides.assign(spaceId, eventId, lane, participantId, null, actorId, at);
      removed = true;
    }
    if (removed) {
      rides.bumpBoardVersion(spaceId, eventId, at);
    }
  }

  // ---- shared ----

  /** Rides in board order with active rider counts ({@code counts} by ride id) and warnings. */
  static List<BoardRide> boardRides(List<RideRow> list, Map<UUID, Long> counts) {
    List<BoardRide> out = new ArrayList<>();
    for (RideRow ride : list) {
      long count = counts.getOrDefault(ride.rideId(), 0L);
      List<Warning> warnings =
          ride.capacity() != null && count > ride.capacity()
              ? List.of(new Warning(Warning.OVER_CAPACITY, count, ride.capacity()))
              : List.of();
      out.add(
          new BoardRide(
              ride.rideId(),
              ride.leg(),
              ride.kind(),
              ride.name(),
              ride.meetingPoint(),
              ride.departureDay(),
              hhmm(ride.departureTime()),
              ride.arrivalPoint(),
              ride.arrivalDay(),
              hhmm(ride.arrivalTime()),
              ride.capacity(),
              ride.driverNote(),
              ride.sortOrder(),
              ride.version(),
              ride.carpool(),
              count,
              warnings,
              ride.leadParticipantId()));
    }
    return out;
  }

  /** Active riders by ride id from one lane's people. */
  private static Map<UUID, Long> laneCounts(List<RidePerson> active) {
    Map<UUID, Long> counts = new HashMap<>();
    for (RidePerson person : active) {
      if (person.rideId() != null) {
        counts.merge(person.rideId(), 1L, Long::sum);
      }
    }
    return counts;
  }

  private static long ridesWithWarnings(List<RideRow> list, Map<UUID, Long> counts) {
    return boardRides(list, counts).stream().filter(r -> !r.warnings().isEmpty()).count();
  }

  private BoardRide boardRide(UUID spaceId, UUID eventId, UUID rideId) {
    RideRow ride = rides.find(spaceId, eventId, rideId).orElseThrow();
    List<RidePerson> active =
        rides.people(spaceId, eventId, ride.lane()).stream()
            .filter(p -> p.submitted() && rideId.equals(p.rideId()))
            .toList();
    return boardRides(List.of(ride), laneCounts(active)).get(0);
  }

  private static List<BoardDay> days(EventRow event) {
    List<BoardDay> out = new ArrayList<>();
    if (event.startDate() == null || event.endDate() == null) {
      return out;
    }
    EventDays period = event.days();
    for (int day = 1; day <= period.count(); day++) {
      out.add(new BoardDay(day, period.date(day)));
    }
    return out;
  }

  static String hhmm(LocalTime time) {
    return time == null ? null : HH_MM.format(time);
  }

  private static RideRepository.Values values(RideRow ride) {
    return new RideRepository.Values(
        ride.name(),
        ride.meetingPoint(),
        ride.departureDay(),
        ride.departureTime(),
        ride.arrivalPoint(),
        ride.arrivalDay(),
        ride.arrivalTime(),
        ride.capacity(),
        ride.driverNote());
  }

  /**
   * The whole working copy. When every ride is in {@code lane} (always so for a vehicle-only event)
   * the people already read for that lane carry every assignment, so the extra read is skipped and
   * a vehicle-only board costs the same queries as before DEC-134.
   */
  private Whole whole(
      UUID spaceId, UUID eventId, List<RideRow> all, List<RidePerson> active, RideLane lane) {
    if (all.stream().allMatch(ride -> ride.lane().equals(lane))) {
      List<RideRepository.Assignment> rows = new ArrayList<>();
      for (RidePerson person : active) {
        if (person.rideId() != null) {
          rows.add(
              new RideRepository.Assignment(
                  person.participantId(), lane.leg(), lane.kind(), person.rideId()));
        }
      }
      return Whole.of(all, active, rows);
    }
    // A car whose driver no longer offers seats is not in {@code all}: its riders have no ride.
    Set<UUID> known = new HashSet<>();
    all.forEach(ride -> known.add(ride.rideId()));
    return Whole.of(
        all,
        active,
        rides.assignments(spaceId, eventId, null).stream()
            .filter(row -> known.contains(row.rideId()))
            .toList());
  }

  /** Counts over active participants: needing a ride, with one, and needing one without one. */
  record Counts(long eligible, long assigned, long unassigned) {

    Counts plus(Counts other) {
      return new Counts(
          eligible + other.eligible, assigned + other.assigned, unassigned + other.unassigned);
    }
  }

  /**
   * The whole working copy for counting and diffing: every ride, the active people (with their "차량
   * 필요"), and each active person's ride per lane. Withdrawn rows are left out.
   */
  record Whole(
      List<RideRow> rides, List<RidePerson> active, Map<RideLane, Map<UUID, UUID>> placements) {

    static Whole of(
        List<RideRow> rides, List<RidePerson> active, List<RideRepository.Assignment> rows) {
      Set<UUID> ids = new HashSet<>();
      for (RidePerson person : active) {
        ids.add(person.participantId());
      }
      Map<RideLane, Map<UUID, UUID>> placements = new HashMap<>();
      for (RideLane lane : RideLane.ORDER) {
        placements.put(lane, new HashMap<>());
      }
      for (RideRepository.Assignment row : rows) {
        if (ids.contains(row.participantId())) {
          placements
              .computeIfAbsent(row.lane(), lane -> new HashMap<>())
              .put(row.participantId(), row.rideId());
        }
      }
      return new Whole(rides, active, placements);
    }

    /**
     * Lanes that have a ride, in trip order; the default lane alone when there is no ride at all,
     * so a vehicle-only event counts exactly as before DEC-134.
     */
    List<RideLane> lanesInUse() {
      List<RideLane> out = new ArrayList<>();
      for (RideLane lane : RideLane.ORDER) {
        if (rides.stream().anyMatch(ride -> ride.lane().equals(lane))) {
          out.add(lane);
        }
      }
      return out.isEmpty() ? List.of(RideLane.DEFAULT) : out;
    }

    /**
     * One lane: a vehicle lane needs the people who want a ride (DEC-118 §4), a flight lane every
     * active person (DEC-134).
     */
    Counts counts(RideLane lane) {
      Map<UUID, UUID> placed = placements.getOrDefault(lane, Map.of());
      long eligible = 0;
      long assigned = 0;
      long unassigned = 0;
      for (RidePerson person : active) {
        boolean has = placed.containsKey(person.participantId());
        if (has) {
          assigned++;
        }
        if (lane.flight() || person.wantsRide()) {
          eligible++;
          if (!has) {
            unassigned++;
          }
        }
      }
      return new Counts(eligible, assigned, unassigned);
    }

    /** The lanes in use added up. */
    Counts counts() {
      Counts total = new Counts(0, 0, 0);
      for (RideLane lane : lanesInUse()) {
        total = total.plus(counts(lane));
      }
      return total;
    }

    /** What participants get to see: a driver's car only once someone rides in it (DEC-170). */
    List<RideRow> shownRides() {
      Map<UUID, Long> counts = memberCounts();
      return rides.stream()
          .filter(ride -> !ride.carpool() || counts.containsKey(ride.rideId()))
          .toList();
    }

    Map<UUID, Long> memberCounts() {
      Map<UUID, Long> counts = new HashMap<>();
      for (Map<UUID, UUID> lane : placements.values()) {
        for (UUID rideId : lane.values()) {
          counts.merge(rideId, 1L, Long::sum);
        }
      }
      return counts;
    }

    /** Active riders of each ride, in the order of {@link #active}. */
    Map<UUID, List<UUID>> members() {
      Map<UUID, List<UUID>> out = new HashMap<>();
      for (RidePerson person : active) {
        for (RideLane lane : RideLane.ORDER) {
          UUID rideId = placements.get(lane).get(person.participantId());
          if (rideId != null) {
            out.computeIfAbsent(rideId, id -> new ArrayList<>()).add(person.participantId());
          }
        }
      }
      return out;
    }
  }

  /**
   * Working copy against the latest publication by content: active participants whose ride differs
   * in some lane, and rides added, deleted, or with other shown values or order.
   */
  record Diff(long changedParticipants, long rideChanges) {

    boolean any() {
      return changedParticipants != 0 || rideChanges != 0;
    }

    static Diff of(Whole whole, RideSnapshot snapshot) {
      Map<RideLane, Map<UUID, SnapshotRide>> published = new HashMap<>();
      for (RideLane lane : RideLane.ORDER) {
        published.put(lane, snapshot.placements(lane));
      }
      long changed = 0;
      for (RidePerson person : whole.active()) {
        UUID id = person.participantId();
        for (RideLane lane : RideLane.ORDER) {
          if (!Objects.equals(
              whole.placements().get(lane).get(id), rideId(published.get(lane).get(id)))) {
            changed++;
            break;
          }
        }
      }
      Map<UUID, SnapshotRide> byId = new HashMap<>();
      for (SnapshotRide ride : snapshot.rides()) {
        byId.put(ride.rideId(), ride);
      }
      long rideChanges = 0;
      Set<UUID> seen = new HashSet<>();
      for (RideRow ride : whole.shownRides()) {
        seen.add(ride.rideId());
        SnapshotRide before = byId.get(ride.rideId());
        if (before == null
            || !before.name().equals(ride.name())
            || !before.lane().equals(ride.lane())
            || !Objects.equals(before.meetingPoint(), ride.meetingPoint())
            || !Objects.equals(before.departureDay(), ride.departureDay())
            || !Objects.equals(before.departureTime(), hhmm(ride.departureTime()))
            || !Objects.equals(before.arrivalPoint(), ride.arrivalPoint())
            || !Objects.equals(before.arrivalDay(), ride.arrivalDay())
            || !Objects.equals(before.arrivalTime(), hhmm(ride.arrivalTime()))
            || !Objects.equals(before.capacity(), ride.capacity())
            || before.sortOrder() != ride.sortOrder()) {
          rideChanges++;
        }
      }
      for (UUID id : byId.keySet()) {
        if (!seen.contains(id)) {
          rideChanges++;
        }
      }
      return new Diff(changed, rideChanges);
    }
  }

  // ---- checks ----

  private UUID openForWrite(UUID actorId, UUID eventId) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!allows(opened, actorId, Permission.RIDE_WRITE)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    return opened.location().spaceId();
  }

  private EventRow lockWritable(UUID spaceId, UUID eventId) {
    EventRow event = events.getForUpdate(spaceId, eventId);
    switch (event.lifecycleStatus()) {
      case "DRAFT", "ACTIVE" -> {}
      case "ENDED" -> throw new SceneException(ErrorCode.EVENT_ENDED);
      case "ARCHIVED" -> throw new SceneException(ErrorCode.EVENT_ARCHIVED);
      default ->
          throw new SceneException(
              ErrorCode.INVALID_STATE_TRANSITION, Map.of("eventStatus", event.lifecycleStatus()));
    }
    return event;
  }

  private boolean allows(EventAccessGate.Opened opened, UUID actorId, Permission permission) {
    if (opened.eventRole() == null) {
      return false;
    }
    EventLocation location = opened.location();
    String effect =
        permissions
            .findEffect(location.spaceId(), location.id(), actorId, permission.name())
            .orElse(null);
    return PermissionEvaluator.allows(
        permission, opened.eventRole(), opened.authorityEnded(), effect);
  }

  private RideRow target(UUID spaceId, UUID eventId, UUID rideId) {
    return rides
        .find(spaceId, eventId, rideId)
        .filter(ride -> !ride.carpool())
        .orElseThrow(() -> new SceneException(ErrorCode.RESOURCE_NOT_FOUND));
  }

  private static void requireVersion(RideRow ride, int expectedVersion) {
    if (ride.version() != expectedVersion) {
      throw new SceneException(
          ErrorCode.CONCURRENT_MODIFICATION, Map.of("version", ride.version()));
    }
  }

  private Instant now() {
    return clock.instant().truncatedTo(ChronoUnit.MICROS);
  }

  /** The lane of a board read: missing parameters are the default lane. */
  private static RideLane lane(String legValue, String kindValue) {
    if (legValue != null && !RideLane.validLeg(legValue)) {
      throw invalid("leg");
    }
    if (kindValue != null && !RideLane.validKind(kindValue)) {
      throw invalid("kind");
    }
    return new RideLane(
        legValue == null ? RideLane.OUTBOUND : legValue,
        kindValue == null ? RideLane.VEHICLE : kindValue);
  }

  /** The lane of a write body ({@code leg}, {@code kind}); missing or null is the default. */
  private static RideLane lane(JsonNode body) {
    String legValue = laneValue(body == null ? null : body.get("leg"), "leg", RideLane::validLeg);
    String kindValue =
        laneValue(body == null ? null : body.get("kind"), "kind", RideLane::validKind);
    return lane(legValue, kindValue);
  }

  private static String laneValue(
      JsonNode node, String fieldName, java.util.function.Predicate<String> valid) {
    if (node == null || node.isNull()) {
      return null;
    }
    if (!node.isString() || !valid.test(node.asString())) {
      throw invalid(fieldName);
    }
    return node.asString();
  }

  /** A vehicle has no arrival: a non-null {@code arrival*} is refused. */
  private static void rejectArrival(JsonNode body) {
    for (String key : List.of("arrivalPoint", "arrivalDay", "arrivalTime")) {
      JsonNode node = body.get(key);
      if (node != null && !node.isNull()) {
        throw invalid(key);
      }
    }
  }

  private static int capacityMax(RideLane lane) {
    return lane.flight() ? FLIGHT_CAPACITY_MAX : CAPACITY_MAX;
  }

  /** Plain text up to {@code max} characters; missing, null or blank is null. */
  private static String text(JsonNode node, int max, String fieldName) {
    if (node == null || node.isNull()) {
      return null;
    }
    if (!node.isString()) {
      throw invalid(fieldName);
    }
    String value = node.asString().strip();
    if (value.codePointCount(0, value.length()) > max) {
      throw invalid(fieldName);
    }
    return value.isEmpty() ? null : value;
  }

  /**
   * An event day from 1. {@code after} more days are taken past the last one: a flight's arrival
   * may be the day after the event ends (a night flight home, 차량-기타 12-17).
   */
  private static Integer day(JsonNode node, EventRow event, String fieldName, int after) {
    if (node == null || node.isNull()) {
      return null;
    }
    int max =
        (event.startDate() == null || event.endDate() == null ? 31 : event.days().count()) + after;
    if (!node.isIntegralNumber()
        || !node.canConvertToInt()
        || node.asInt() < 1
        || node.asInt() > max) {
      throw invalid(fieldName);
    }
    return node.asInt();
  }

  private static LocalTime clock(JsonNode node, String fieldName) {
    if (node == null || node.isNull()) {
      return null;
    }
    if (!node.isString() || !node.asString().matches("([01][0-9]|2[0-3]):[0-5][0-9]")) {
      throw invalid(fieldName);
    }
    return LocalTime.parse(node.asString(), HH_MM.withLocale(Locale.ROOT));
  }

  /**
   * 1–100 for a vehicle, 1–500 for a flight. A lane with no kind (an edit before the ride is read)
   * allows the larger range; the caller checks the ride's own limit.
   */
  private static Integer capacity(JsonNode node, RideLane lane) {
    if (node == null || node.isNull()) {
      return null;
    }
    int max = lane.kind() == null || lane.flight() ? FLIGHT_CAPACITY_MAX : CAPACITY_MAX;
    if (!node.isIntegralNumber()
        || !node.canConvertToInt()
        || node.asInt() < 1
        || node.asInt() > max) {
      throw invalid("capacity");
    }
    return node.asInt();
  }

  private static List<Change> changes(JsonNode body) {
    return RequestBodies.changes(body, CHANGES_MAX, "fromRideId", "toRideId", "leg").stream()
        .map(m -> new Change(m.participantId(), m.from(), m.to()))
        .toList();
  }

  private record Change(UUID participantId, UUID fromRideId, UUID toRideId) {}
}
