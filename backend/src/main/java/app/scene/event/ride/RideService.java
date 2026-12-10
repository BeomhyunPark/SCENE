package app.scene.event.ride;

import app.scene.common.audit.AuditActions;
import app.scene.common.audit.AuditLogRepository;
import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.permission.Permission;
import app.scene.common.permission.PermissionEvaluator;
import app.scene.event.feed.FeedArea;
import app.scene.event.feed.ParticipantFeedVersions;
import app.scene.event.group.ActiveParticipant;
import app.scene.event.group.GroupRepository;
import app.scene.event.group.Publication;
import app.scene.event.group.Snapshot;
import app.scene.event.lifecycle.EventAccessGate;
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
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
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
 * Vehicle working copy and publication (#961, DEC-113, api.md "차량"). The same shape as rooms
 * (DEC-085) without gender, lodging, review or auto assignment. The board read needs effective
 * {@code RIDE_WRITE} or an active space owner or admin; every write and the publication need
 * effective {@code RIDE_WRITE}. Writes run 404 → 403 → 400 → 409 state → 404 target → 409 version
 * or conflict → 409 rule → result, and lock the event row.
 *
 * <p>Capacity is never blocked; it comes back as a warning. Anyone active can ride; "차량 필요" only
 * decides who counts as unassigned. A publication writes audit {@code RIDES_PUBLISHED}, raises
 * {@code participant_feed_versions.rides} and makes {@code RIDE_PUBLISHED} notifications in the
 * same transaction. Unlike rooms, vehicles show before check-in (DEC-113 §9).
 */
@Service
public class RideService {

  public static final int NAME_MAX = 50;
  public static final int MEETING_POINT_MAX = 100;
  public static final int DRIVER_NOTE_MAX = 200;
  public static final int CAPACITY_MAX = 100;
  public static final int RIDES_MAX = 100;
  public static final int CHANGES_MAX = 200;
  public static final String OUTBOUND = "OUTBOUND";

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
  public Board board(UUID actorId, UUID eventId) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!allows(opened, actorId, Permission.RIDE_WRITE) && !opened.membership().seesEveryEvent()) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    UUID spaceId = opened.location().spaceId();
    EventRow event =
        events
            .find(spaceId, eventId)
            .orElseThrow(() -> new SceneException(ErrorCode.RESOURCE_NOT_FOUND));
    List<RideRow> list = rides.rides(spaceId, eventId);
    List<RidePerson> people = rides.people(spaceId, eventId);
    List<RidePerson> active = people.stream().filter(RidePerson::submitted).toList();
    Optional<RidePublication> latest = rides.latestPublication(spaceId, eventId);
    RideSnapshot snapshot = latest.map(RidePublication::snapshot).orElse(RideSnapshot.EMPTY);
    Map<UUID, SnapshotRide> placements = snapshot.placements();

    Optional<Publication> groupPublication = groups.latestPublication(spaceId, eventId);
    Map<UUID, Snapshot.Placement> groupPlacements =
        groupPublication.map(p -> p.snapshot().placements()).orElse(Map.of());
    Map<UUID, UUID> draftGroups = new HashMap<>();
    if (allows(opened, actorId, Permission.GROUP_WRITE)) {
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
              person.wantsRide(),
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
    Counts counts = Counts.of(active);
    Diff diff = Diff.of(list, active, snapshot);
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
    return new Board(
        event.lifecycleStatus(),
        rides.boardVersion(spaceId, eventId),
        transportAsked,
        boardRides(list, active),
        participants,
        withdrawn,
        publication,
        boardGroups,
        days(event));
  }

  // ---- vehicles ----

  @Transactional
  public RideWritten create(UUID actorId, UUID eventId, JsonNode body) {
    UUID spaceId = openForWrite(actorId, eventId);
    if (body == null || !body.isObject()) {
      throw invalid("name");
    }
    rejectLeg(body);
    String name = requiredName(body.get("name"));
    String point = text(body.get("meetingPoint"), MEETING_POINT_MAX, "meetingPoint");
    LocalTime time = departureTime(body.get("departureTime"));
    Integer capacity = capacity(body.get("capacity"));
    String note = text(body.get("driverNote"), DRIVER_NOTE_MAX, "driverNote");
    // The day's range is the event period, read under the lock.
    EventRow event = lockWritable(spaceId, eventId);
    RideRepository.Values values =
        new RideRepository.Values(
            name, point, departureDay(body.get("departureDay"), event), time, capacity, note);

    if (rides.rides(spaceId, eventId).size() >= RIDES_MAX) {
      throw new SceneException(ErrorCode.CONFLICT, Map.of("reason", "RIDE_LIMIT"));
    }
    if (rides.nameTaken(spaceId, eventId, values.name(), null)) {
      throw new SceneException(ErrorCode.CONFLICT);
    }
    Instant now = now();
    UUID rideId = UUID.randomUUID();
    rides.insert(spaceId, eventId, rideId, values, actorId, now);
    long boardVersion = rides.bumpBoardVersion(spaceId, eventId, now);
    return new RideWritten(boardRide(spaceId, eventId, rideId), boardVersion);
  }

  /**
   * Changes the given fields; a key left out keeps its value and {@code null} clears it ({@code
   * name} cannot be cleared). The same values change nothing.
   */
  @Transactional
  public RideWritten update(UUID actorId, UUID eventId, UUID rideId, JsonNode body) {
    UUID spaceId = openForWrite(actorId, eventId);
    if (body == null || !body.isObject()) {
      throw invalid("expectedVersion");
    }
    rejectLeg(body);
    String name = body.has("name") ? requiredName(body.get("name")) : null;
    String point =
        body.has("meetingPoint")
            ? text(body.get("meetingPoint"), MEETING_POINT_MAX, "meetingPoint")
            : null;
    LocalTime time = body.has("departureTime") ? departureTime(body.get("departureTime")) : null;
    Integer capacity = body.has("capacity") ? capacity(body.get("capacity")) : null;
    String note =
        body.has("driverNote") ? text(body.get("driverNote"), DRIVER_NOTE_MAX, "driverNote") : null;
    int expectedVersion = requiredVersion(body.get("expectedVersion"));
    EventRow event = lockWritable(spaceId, eventId);
    Integer day = body.has("departureDay") ? departureDay(body.get("departureDay"), event) : null;

    RideRow ride = target(spaceId, eventId, rideId);
    requireVersion(ride, expectedVersion);
    RideRepository.Values next =
        new RideRepository.Values(
            name == null ? ride.name() : name,
            body.has("meetingPoint") ? point : ride.meetingPoint(),
            body.has("departureDay") ? day : ride.departureDay(),
            body.has("departureTime") ? time : ride.departureTime(),
            body.has("capacity") ? capacity : ride.capacity(),
            body.has("driverNote") ? note : ride.driverNote());
    if (next.equals(values(ride))) {
      return new RideWritten(
          boardRide(spaceId, eventId, rideId), rides.boardVersion(spaceId, eventId));
    }
    if (!next.name().equals(ride.name())
        && rides.nameTaken(spaceId, eventId, next.name(), rideId)) {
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
          spaceId, eventId, participantId, rideId, null, RideRepository.RIDE_DELETED, actorId, now);
    }
    rides.delete(spaceId, eventId, rideId);
    long boardVersion = rides.bumpBoardVersion(spaceId, eventId, now);
    return new RideDeleted(members.size(), boardVersion);
  }

  @Transactional
  public BoardVersion reorder(UUID actorId, UUID eventId, JsonNode body) {
    UUID spaceId = openForWrite(actorId, eventId);
    List<UUID> order = uuidList(field(body, "rideIds"), "rideIds");
    lockWritable(spaceId, eventId);

    List<RideRow> current = rides.rides(spaceId, eventId);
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
   * CONCURRENT_MODIFICATION}) → not active (409 {@code INVALID_STATE_TRANSITION}).
   */
  @Transactional
  public Assigned assign(UUID actorId, UUID eventId, JsonNode body) {
    UUID spaceId = openForWrite(actorId, eventId);
    List<Change> changes = changes(body);
    lockWritable(spaceId, eventId);

    List<UUID> ids = new ArrayList<>();
    for (Change change : changes) {
      ids.add(change.participantId());
    }
    Map<UUID, RidePerson> current = new HashMap<>();
    for (RidePerson person : rides.people(spaceId, eventId, ids)) {
      current.put(person.participantId(), person);
    }
    if (current.size() != ids.size()) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    List<RideRow> list = rides.rides(spaceId, eventId);
    Set<UUID> known = new HashSet<>();
    for (RideRow ride : list) {
      known.add(ride.rideId());
    }
    for (Change change : changes) {
      if (change.toRideId() != null && !known.contains(change.toRideId())) {
        throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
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
    Instant at = now();
    Set<UUID> touched = new HashSet<>();
    for (Change change : moves) {
      UUID before = current.get(change.participantId()).rideId();
      rides.assign(spaceId, eventId, change.participantId(), change.toRideId(), actorId, at);
      rides.log(
          spaceId,
          eventId,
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
    List<RidePerson> active =
        rides.people(spaceId, eventId).stream().filter(RidePerson::submitted).toList();
    List<RideState> states = new ArrayList<>();
    for (BoardRide ride : boardRides(list, active)) {
      if (touched.contains(ride.rideId())) {
        states.add(new RideState(ride.rideId(), ride.memberCount(), ride.warnings()));
      }
    }
    return new Assigned(moves.size(), alreadyApplied, boardVersion, states);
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
    boolean confirmUnassigned = optionalFlag(field(body, "confirmUnassigned"), "confirmUnassigned");
    JsonNode notifyNode = field(body, "notify");
    boolean notify =
        notifyNode == null || notifyNode.isNull() || optionalFlag(notifyNode, "notify");
    EventRow event = lockWritable(spaceId, eventId);

    long boardVersion = rides.boardVersion(spaceId, eventId);
    if (boardVersion != expected) {
      throw new SceneException(
          ErrorCode.CONCURRENT_MODIFICATION, Map.of("boardVersion", boardVersion));
    }
    List<RideRow> list = rides.rides(spaceId, eventId);
    List<RidePerson> active =
        rides.people(spaceId, eventId).stream().filter(RidePerson::submitted).toList();
    Optional<RidePublication> latest = rides.latestPublication(spaceId, eventId);
    RideSnapshot before = latest.map(RidePublication::snapshot).orElse(RideSnapshot.EMPTY);
    Diff diff = Diff.of(list, active, before);
    Counts counts = Counts.of(active);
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
          ridesWithWarnings(list, active),
          0);
    }
    if (counts.unassigned() > 0 && !confirmUnassigned) {
      throw new SceneException(
          ErrorCode.CONFIRMATION_REQUIRED, Map.of("unassignedCount", counts.unassigned()));
    }

    Map<UUID, List<UUID>> members = new HashMap<>();
    for (RidePerson person : active) {
      if (person.rideId() != null) {
        members
            .computeIfAbsent(person.rideId(), id -> new ArrayList<>())
            .add(person.participantId());
      }
    }
    List<SnapshotRide> snapshotRides = new ArrayList<>();
    for (RideRow ride : list) {
      snapshotRides.add(
          new SnapshotRide(
              ride.rideId(),
              ride.leg(),
              ride.name(),
              ride.meetingPoint(),
              ride.departureDay(),
              hhmm(ride.departureTime()),
              ride.capacity(),
              ride.sortOrder(),
              members.getOrDefault(ride.rideId(), List.of())));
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
    long warned = ridesWithWarnings(list, active);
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
   * {@code RIDE_PUBLISHED} (api.md "차량"). The first publication tells everyone with a vehicle;
   * later ones tell people whose vehicle changed and people whose vehicle got another name, meeting
   * point or departure. Texts carry the reader's own vehicle only. Check-in does not matter.
   */
  private long notifyParticipants(
      UUID spaceId,
      UUID eventId,
      EventRow event,
      List<RidePerson> active,
      boolean republish,
      RideSnapshot before,
      RideSnapshot next) {
    Map<UUID, SnapshotRide> was = before.placements();
    Map<UUID, SnapshotRide> now = next.placements();
    Map<NotificationDraft, List<UUID>> drafts = new LinkedHashMap<>();
    for (RidePerson person : active) {
      UUID id = person.participantId();
      SnapshotRide from = was.get(id);
      SnapshotRide to = now.get(id);
      NotificationDraft draft = null;
      if (!republish) {
        if (to != null) {
          draft = draft(to, event, "차량이 정해졌어요");
        }
      } else if (!Objects.equals(rideId(from), rideId(to))) {
        draft =
            to == null
                ? new NotificationDraft(
                    RIDE_PUBLISHED, TARGET_RIDE, null, "차량 배정이 바뀌었어요", "홈에서 확인해 주세요", false)
                : draft(to, event, "차량이 바뀌었어요");
      } else if (to != null && !summary(to, event).equals(summary(from, event))) {
        draft = draft(to, event, "차량 정보가 바뀌었어요");
      }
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

  private static NotificationDraft draft(SnapshotRide ride, EventRow event, String title) {
    return new NotificationDraft(
        RIDE_PUBLISHED, TARGET_RIDE, ride.rideId(), title, summary(ride, event), false);
  }

  /** {@code 1호차 · 교회 앞 · 1월 22일 (금) 07:30}; parts that are not set are left out. */
  static String summary(SnapshotRide ride, EventRow event) {
    List<String> parts = new ArrayList<>();
    parts.add(ride.name());
    if (ride.meetingPoint() != null) {
      parts.add(ride.meetingPoint());
    }
    String when = departure(departureDate(event, ride.departureDay()), ride.departureTime());
    if (when != null) {
      parts.add(when);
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
    return event.startDate().plusDays(day - 1L);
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
            .map(p -> p.snapshot().placements().containsKey(participantId))
            .orElse(false);
    if (published) {
      feedVersions.bump(spaceId, eventId, FeedArea.RIDES);
    }
    RidePerson row =
        rides.people(spaceId, eventId, List.of(participantId)).stream().findFirst().orElse(null);
    if (row == null || row.rideId() == null) {
      return Optional.empty();
    }
    RideRow ride = rides.find(spaceId, eventId, row.rideId()).orElseThrow();
    rides.log(
        spaceId, eventId, participantId, row.rideId(), null, RideRepository.WITHDRAWN, actorId, at);
    rides.assign(spaceId, eventId, participantId, null, actorId, at);
    rides.bumpBoardVersion(spaceId, eventId, at);
    return Optional.of(new RemovedRide(ride.rideId(), ride.name()));
  }

  // ---- shared ----

  /** Vehicles in board order with active rider counts and warnings. */
  static List<BoardRide> boardRides(List<RideRow> list, List<RidePerson> active) {
    Map<UUID, Long> counts = new HashMap<>();
    for (RidePerson person : active) {
      if (person.rideId() != null) {
        counts.merge(person.rideId(), 1L, Long::sum);
      }
    }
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
              ride.name(),
              ride.meetingPoint(),
              ride.departureDay(),
              hhmm(ride.departureTime()),
              ride.capacity(),
              ride.driverNote(),
              ride.sortOrder(),
              ride.version(),
              count,
              warnings));
    }
    return out;
  }

  private static long ridesWithWarnings(List<RideRow> list, List<RidePerson> active) {
    return boardRides(list, active).stream().filter(r -> !r.warnings().isEmpty()).count();
  }

  private BoardRide boardRide(UUID spaceId, UUID eventId, UUID rideId) {
    RideRow ride = rides.find(spaceId, eventId, rideId).orElseThrow();
    List<RidePerson> active =
        rides.people(spaceId, eventId).stream()
            .filter(p -> p.submitted() && rideId.equals(p.rideId()))
            .toList();
    return boardRides(List.of(ride), active).get(0);
  }

  private static List<BoardDay> days(EventRow event) {
    List<BoardDay> out = new ArrayList<>();
    if (event.startDate() == null || event.endDate() == null) {
      return out;
    }
    int count = (int) ChronoUnit.DAYS.between(event.startDate(), event.endDate()) + 1;
    for (int day = 1; day <= count; day++) {
      out.add(new BoardDay(day, event.startDate().plusDays(day - 1L)));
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
        ride.capacity(),
        ride.driverNote());
  }

  /** Counts over active participants: wanting a ride, with one, and wanting one without one. */
  record Counts(long eligible, long assigned, long unassigned) {

    static Counts of(List<RidePerson> active) {
      long eligible = 0;
      long assigned = 0;
      long unassigned = 0;
      for (RidePerson person : active) {
        boolean placed = person.rideId() != null;
        if (placed) {
          assigned++;
        }
        if (person.wantsRide()) {
          eligible++;
          if (!placed) {
            unassigned++;
          }
        }
      }
      return new Counts(eligible, assigned, unassigned);
    }
  }

  /**
   * Working copy against the latest publication by content: active participants whose vehicle
   * differs, and vehicles added, deleted, or with other shown values or order.
   */
  record Diff(long changedParticipants, long rideChanges) {

    boolean any() {
      return changedParticipants != 0 || rideChanges != 0;
    }

    static Diff of(List<RideRow> list, List<RidePerson> active, RideSnapshot snapshot) {
      Map<UUID, SnapshotRide> placements = snapshot.placements();
      long changed = 0;
      for (RidePerson person : active) {
        if (!Objects.equals(person.rideId(), rideId(placements.get(person.participantId())))) {
          changed++;
        }
      }
      Map<UUID, SnapshotRide> published = new HashMap<>();
      for (SnapshotRide ride : snapshot.rides()) {
        published.put(ride.rideId(), ride);
      }
      long rideChanges = 0;
      Set<UUID> seen = new HashSet<>();
      for (RideRow ride : list) {
        seen.add(ride.rideId());
        SnapshotRide before = published.get(ride.rideId());
        if (before == null
            || !before.name().equals(ride.name())
            || !Objects.equals(before.meetingPoint(), ride.meetingPoint())
            || !Objects.equals(before.departureDay(), ride.departureDay())
            || !Objects.equals(before.departureTime(), hhmm(ride.departureTime()))
            || !Objects.equals(before.capacity(), ride.capacity())
            || before.sortOrder() != ride.sortOrder()) {
          rideChanges++;
        }
      }
      for (UUID id : published.keySet()) {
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

  /** January has the outbound leg only; {@code leg} other than OUTBOUND is refused. */
  private static void rejectLeg(JsonNode body) {
    JsonNode leg = body.get("leg");
    if (leg != null && !(leg.isString() && OUTBOUND.equals(leg.asString()))) {
      throw invalid("leg");
    }
  }

  private static String requiredName(JsonNode node) {
    if (node == null || !node.isString()) {
      throw invalid("name");
    }
    String name = node.asString().strip();
    int length = name.codePointCount(0, name.length());
    if (length < 1 || length > NAME_MAX) {
      throw invalid("name");
    }
    return name;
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

  private static Integer departureDay(JsonNode node, EventRow event) {
    if (node == null || node.isNull()) {
      return null;
    }
    int max =
        event.startDate() == null || event.endDate() == null
            ? 31
            : (int) ChronoUnit.DAYS.between(event.startDate(), event.endDate()) + 1;
    if (!node.isIntegralNumber()
        || !node.canConvertToInt()
        || node.asInt() < 1
        || node.asInt() > max) {
      throw invalid("departureDay");
    }
    return node.asInt();
  }

  private static LocalTime departureTime(JsonNode node) {
    if (node == null || node.isNull()) {
      return null;
    }
    if (!node.isString() || !node.asString().matches("([01][0-9]|2[0-3]):[0-5][0-9]")) {
      throw invalid("departureTime");
    }
    return LocalTime.parse(node.asString(), HH_MM.withLocale(Locale.ROOT));
  }

  private static Integer capacity(JsonNode node) {
    if (node == null || node.isNull()) {
      return null;
    }
    if (!node.isIntegralNumber()
        || !node.canConvertToInt()
        || node.asInt() < 1
        || node.asInt() > CAPACITY_MAX) {
      throw invalid("capacity");
    }
    return node.asInt();
  }

  private static int requiredVersion(JsonNode node) {
    if (node == null || !node.isIntegralNumber() || !node.canConvertToInt() || node.asInt() < 0) {
      throw invalid("expectedVersion");
    }
    return node.asInt();
  }

  private static int requiredVersion(String value) {
    if (value == null || !value.matches("[0-9]{1,9}")) {
      throw invalid("expectedVersion");
    }
    return Integer.parseInt(value);
  }

  private static long requiredBoardVersion(JsonNode node) {
    if (node == null || !node.isIntegralNumber() || !node.canConvertToLong() || node.asLong() < 0) {
      throw invalid("expectedBoardVersion");
    }
    return node.asLong();
  }

  private static boolean optionalFlag(JsonNode node, String fieldName) {
    if (node == null || node.isNull()) {
      return false;
    }
    if (!node.isBoolean()) {
      throw invalid(fieldName);
    }
    return node.asBoolean();
  }

  private static List<UUID> uuidList(JsonNode node, String fieldName) {
    if (node == null || !node.isArray()) {
      throw invalid(fieldName);
    }
    List<UUID> out = new ArrayList<>();
    for (JsonNode item : node) {
      UUID id = uuid(item);
      if (id == null) {
        throw invalid(fieldName);
      }
      out.add(id);
    }
    return out;
  }

  private static List<Change> changes(JsonNode body) {
    JsonNode node = field(body, "changes");
    if (node == null || !node.isArray() || node.isEmpty() || node.size() > CHANGES_MAX) {
      throw invalid("changes");
    }
    List<Change> out = new ArrayList<>();
    Set<UUID> seen = new LinkedHashSet<>();
    for (JsonNode item : node) {
      if (!item.isObject() || !item.has("fromRideId") || !item.has("toRideId") || item.has("leg")) {
        throw invalid("changes");
      }
      UUID participantId = uuid(item.get("participantId"));
      if (participantId == null || !seen.add(participantId)) {
        throw invalid("changes");
      }
      out.add(
          new Change(
              participantId,
              nullableUuid(item.get("fromRideId")),
              nullableUuid(item.get("toRideId"))));
    }
    return out;
  }

  private static UUID nullableUuid(JsonNode node) {
    if (node.isNull()) {
      return null;
    }
    UUID id = uuid(node);
    if (id == null) {
      throw invalid("changes");
    }
    return id;
  }

  private static UUID uuid(JsonNode node) {
    if (node == null || !node.isString()) {
      return null;
    }
    try {
      UUID id = UUID.fromString(node.asString());
      return id.toString().equalsIgnoreCase(node.asString()) ? id : null;
    } catch (IllegalArgumentException malformed) {
      return null;
    }
  }

  private static JsonNode field(JsonNode body, String name) {
    return body == null || !body.isObject() ? null : body.get(name);
  }

  private static SceneException invalid(String fieldName) {
    return new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", fieldName));
  }

  private record Change(UUID participantId, UUID fromRideId, UUID toRideId) {}
}
