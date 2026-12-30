package app.scene.event.headcount;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.event.checkin.CheckInToday;
import app.scene.event.checkin.Departure;
import app.scene.event.checkin.DepartureRepository;
import app.scene.event.group.GroupRepository;
import app.scene.event.group.MemberRow;
import app.scene.event.group.Snapshot;
import app.scene.event.headcount.HeadcountViews.Contact;
import app.scene.event.headcount.HeadcountViews.Count;
import app.scene.event.headcount.HeadcountViews.Headcount;
import app.scene.event.headcount.HeadcountViews.Member;
import app.scene.event.headcount.HeadcountViews.RideCount;
import app.scene.event.headcount.HeadcountViews.Section;
import app.scene.event.headcount.mapper.HeadcountMapper;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.privacy.PrivacyLogs;
import app.scene.event.ride.RideRepository;
import app.scene.event.ride.RideSnapshot;
import app.scene.event.ride.RideSnapshot.SnapshotRide;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/**
 * Who is here before a bus leaves or a group moves (DEC-176, api.md "인원 확인"). Everything reads the
 * latest ride and group publications, so the counts match what participants see.
 *
 * <ul>
 *   <li>The 담당 of a vehicle counts everyone in it. A 조장 or 부조장 in the same vehicle counts the
 *       members of their own group who are in it. Both write the same marks, so the numbers add up.
 *   <li>A 조장 or 부조장 also counts their whole group, apart from the vehicle. Members who left (귀가)
 *       are not in it.
 *   <li>Everyone else, another vehicle, a carpool and an unknown id are the same {@code 404}.
 * </ul>
 *
 * A round ends by itself {@link #ROUND} after its last mark, so yesterday's marks never look like
 * today's. Marks are not arrivals: {@code checkins} does not change. The phone of someone not here
 * yet is sent one person at a time and leaves one {@code privacy_logs} row. Every call runs in the
 * caller's transaction.
 */
@Component
public class HeadcountService {

  static final String RIDE = "RIDE";
  static final String GROUP = "GROUP";

  /** How long after its last mark a round still counts. */
  static final Duration ROUND = Duration.ofHours(6);

  private final HeadcountMapper marks;
  private final RideRepository rides;
  private final GroupRepository groups;
  private final DepartureRepository departures;
  private final CheckInToday today;
  private final EventRepository events;
  private final PrivacyLogs privacyLogs;
  private final JsonMapper json;
  private final Clock clock;

  public HeadcountService(
      HeadcountMapper marks,
      RideRepository rides,
      GroupRepository groups,
      DepartureRepository departures,
      CheckInToday today,
      EventRepository events,
      PrivacyLogs privacyLogs,
      JsonMapper json,
      Clock clock) {
    this.marks = marks;
    this.rides = rides;
    this.groups = groups;
    this.departures = departures;
    this.today = today;
    this.events = events;
    this.privacyLogs = privacyLogs;
    this.json = json;
    this.clock = clock;
  }

  /** What one reader counts: a published vehicle or group and the people in it they may see. */
  record Scope(
      UUID spaceId,
      UUID eventId,
      String target,
      UUID targetId,
      String name,
      List<UUID> memberIds,
      Map<UUID, Snapshot.Placement> placements) {}

  // ---- participant ----

  /** The vehicles this participant counts, by ride id. Empty for most people. */
  public Map<UUID, RideCount> rideCounts(
      UUID spaceId, UUID eventId, UUID selfId, RideSnapshot snapshot) {
    List<Scope> scopes = new ArrayList<>();
    List<SnapshotRide> mine = snapshot.ridesOf(selfId);
    if (mine.isEmpty()) {
      return Map.of();
    }
    Set<UUID> led = new HashSet<>(marks.findLedRides(spaceId, eventId, selfId));
    Map<UUID, Snapshot.Placement> placements = placements(spaceId, eventId);
    for (SnapshotRide ride : mine) {
      rideScope(spaceId, eventId, selfId, ride, led, placements).ifPresent(scopes::add);
    }
    Map<UUID, RideCount> out = new HashMap<>();
    for (RideCount count : counts(spaceId, eventId, scopes)) {
      out.put(count.rideId(), count);
    }
    return out;
  }

  /** The numbers of a group whose reader leads it. */
  public Count groupCount(UUID spaceId, UUID eventId, UUID selfId) {
    Headcount view = view(groupScope(spaceId, eventId, selfId));
    return new Count(view.present(), view.total());
  }

  /** The scope of a participant: {@code rideId} set for a vehicle, null for their own group. */
  Scope scope(UUID spaceId, UUID eventId, UUID selfId, UUID rideId) {
    if (groups.active(spaceId, eventId, List.of(selfId)).isEmpty()) {
      throw notFound();
    }
    if (rideId == null) {
      return groupScope(spaceId, eventId, selfId);
    }
    SnapshotRide ride =
        published(spaceId, eventId).stream()
            .filter(r -> r.rideId().equals(rideId) && r.memberIds().contains(selfId))
            .findFirst()
            .orElseThrow(HeadcountService::notFound);
    return rideScope(
            spaceId,
            eventId,
            selfId,
            ride,
            new HashSet<>(marks.findLedRides(spaceId, eventId, selfId)),
            placements(spaceId, eventId))
        .orElseThrow(HeadcountService::notFound);
  }

  /**
   * The phone of one person of the scope who is not marked, for a call. Someone already here is
   * {@code 404}: there is nobody to call.
   */
  Contact contact(Scope scope, UUID selfId, UUID participantId) {
    Optional<String> phone = phone(scope, participantId);
    if (phone.isPresent()) {
      ObjectNode detail = json.createObjectNode();
      detail.put("target", scope.target());
      detail.put("targetId", scope.targetId().toString());
      detail.putArray("fields").add("phone");
      privacyLogs.participantContactView(
          scope.spaceId(),
          scope.eventId(),
          selfId,
          participantId,
          PrivacyLogs.PARTICIPANT_HEADCOUNT,
          detail);
    }
    return new Contact(phone.orElse(null));
  }

  private Optional<Scope> rideScope(
      UUID spaceId,
      UUID eventId,
      UUID selfId,
      SnapshotRide ride,
      Set<UUID> led,
      Map<UUID, Snapshot.Placement> placements) {
    if (ride.byDriver()) {
      return Optional.empty();
    }
    List<UUID> members = ride.memberIds();
    if (!led.contains(ride.rideId())) {
      Snapshot.Placement mine = placements.get(selfId);
      if (mine == null || !leads(mine)) {
        return Optional.empty();
      }
      UUID groupId = mine.group().groupId();
      members =
          members.stream()
              .filter(
                  id ->
                      placements.containsKey(id)
                          && placements.get(id).group().groupId().equals(groupId))
              .toList();
    }
    return Optional.of(
        new Scope(spaceId, eventId, RIDE, ride.rideId(), ride.name(), members, placements));
  }

  private Scope groupScope(UUID spaceId, UUID eventId, UUID selfId) {
    Map<UUID, Snapshot.Placement> placements = placements(spaceId, eventId);
    Snapshot.Placement mine = placements.get(selfId);
    if (mine == null || !leads(mine)) {
      throw notFound();
    }
    return new Scope(
        spaceId,
        eventId,
        GROUP,
        mine.group().groupId(),
        mine.group().name(),
        mine.group().members().stream().map(Snapshot.SnapshotMember::participantId).toList(),
        placements);
  }

  private static boolean leads(Snapshot.Placement placement) {
    return placement.leader() || placement.deputy();
  }

  // ---- operator ----

  /** Every published vehicle, for an operator. */
  List<RideCount> allRideCounts(UUID spaceId, UUID eventId) {
    List<Scope> scopes = new ArrayList<>();
    for (SnapshotRide ride : published(spaceId, eventId)) {
      if (!ride.byDriver()) {
        scopes.add(whole(spaceId, eventId, ride, Map.of()));
      }
    }
    return counts(spaceId, eventId, scopes);
  }

  /** The whole of one published vehicle, for an operator. */
  Scope rideScope(UUID spaceId, UUID eventId, UUID rideId) {
    return published(spaceId, eventId).stream()
        .filter(ride -> ride.rideId().equals(rideId) && !ride.byDriver())
        .findFirst()
        .map(ride -> whole(spaceId, eventId, ride, placements(spaceId, eventId)))
        .orElseThrow(HeadcountService::notFound);
  }

  private static Scope whole(
      UUID spaceId, UUID eventId, SnapshotRide ride, Map<UUID, Snapshot.Placement> placements) {
    return new Scope(
        spaceId, eventId, RIDE, ride.rideId(), ride.name(), ride.memberIds(), placements);
  }

  // ---- shared ----

  Headcount view(Scope scope) {
    Map<UUID, MemberRow> rows = rows(scope);
    Set<UUID> here =
        marked(scope.spaceId(), scope.eventId(), scope.target(), List.of(scope.targetId()))
            .getOrDefault(scope.targetId(), Set.of());
    boolean desk =
        GROUP.equals(scope.target()) && rows.values().stream().anyMatch(MemberRow::checkedIn);
    Map<UUID, List<Member>> byGroup = new HashMap<>();
    Map<UUID, Snapshot.SnapshotGroup> known = new HashMap<>();
    int present = 0;
    int total = 0;
    for (UUID id : scope.memberIds()) {
      MemberRow row = rows.get(id);
      if (row == null) {
        continue;
      }
      Snapshot.Placement placement = scope.placements().get(id);
      UUID groupId = placement == null ? null : placement.group().groupId();
      if (placement != null) {
        known.put(groupId, placement.group());
      }
      boolean marked = here.contains(id);
      total++;
      present += marked ? 1 : 0;
      byGroup
          .computeIfAbsent(groupId, key -> new ArrayList<>())
          .add(new Member(id, row.name(), row.cohort(), marked, desk && !row.checkedIn()));
    }
    List<Section> sections = new ArrayList<>();
    known.values().stream()
        .sorted(
            Comparator.comparingInt(Snapshot.SnapshotGroup::sortOrder)
                .thenComparing(Snapshot.SnapshotGroup::groupId))
        .forEach(group -> sections.add(new Section(group.name(), byGroup.get(group.groupId()))));
    if (byGroup.containsKey(null)) {
      sections.add(new Section(null, byGroup.get(null)));
    }
    return new Headcount(scope.name(), present, total, sections);
  }

  /** Marks one person as here or not. Someone outside the scope is {@code 404}. */
  Headcount mark(Scope scope, UUID participantId, boolean present) {
    requireWritable(scope);
    if (!rows(scope).containsKey(participantId)) {
      throw notFound();
    }
    Instant now = clock.instant().truncatedTo(ChronoUnit.MICROS);
    marks.deleteFinishedRound(
        scope.spaceId(), scope.eventId(), scope.target(), scope.targetId(), now.minus(ROUND));
    if (present) {
      marks.upsertMark(
          scope.spaceId(), scope.eventId(), scope.target(), scope.targetId(), participantId, now);
    } else {
      marks.deleteMarks(
          scope.spaceId(),
          scope.eventId(),
          scope.target(),
          scope.targetId(),
          List.of(participantId));
    }
    return view(scope);
  }

  /** Counts again from zero: only the people this reader counts. */
  Headcount restart(Scope scope) {
    requireWritable(scope);
    if (!scope.memberIds().isEmpty()) {
      marks.deleteMarks(
          scope.spaceId(), scope.eventId(), scope.target(), scope.targetId(), scope.memberIds());
    }
    return view(scope);
  }

  /** The phone of someone of the scope who is not here yet; empty when they gave none. */
  Optional<String> phone(Scope scope, UUID participantId) {
    MemberRow row = rows(scope).get(participantId);
    boolean here =
        marked(scope.spaceId(), scope.eventId(), scope.target(), List.of(scope.targetId()))
            .getOrDefault(scope.targetId(), Set.of())
            .contains(participantId);
    if (row == null || here) {
      throw notFound();
    }
    return Optional.ofNullable(row.phone()).filter(phone -> !phone.isBlank());
  }

  /** Active people of the scope; for a group, without the members who left (귀가). */
  private Map<UUID, MemberRow> rows(Scope scope) {
    Map<UUID, Departure> departed =
        GROUP.equals(scope.target())
            ? departures.byParticipant(
                scope.spaceId(), scope.eventId(), today.since(scope.spaceId(), scope.eventId()))
            : Map.of();
    Map<UUID, MemberRow> out = new HashMap<>();
    for (MemberRow row : groups.memberRows(scope.spaceId(), scope.eventId(), scope.memberIds())) {
      Departure departure = departed.get(row.participantId());
      if (row.checkedIn() && departure != null && "DEPARTED".equals(departure.status())) {
        continue;
      }
      out.put(row.participantId(), row);
    }
    return out;
  }

  private List<RideCount> counts(UUID spaceId, UUID eventId, List<Scope> scopes) {
    if (scopes.isEmpty()) {
      return List.of();
    }
    List<UUID> everyone =
        scopes.stream().map(Scope::memberIds).flatMap(Collection::stream).distinct().toList();
    Set<UUID> active = new HashSet<>();
    if (!everyone.isEmpty()) {
      groups.active(spaceId, eventId, everyone).forEach(p -> active.add(p.participantId()));
    }
    Map<UUID, Set<UUID>> marked =
        marked(spaceId, eventId, RIDE, scopes.stream().map(Scope::targetId).toList());
    List<RideCount> out = new ArrayList<>();
    for (Scope scope : scopes) {
      Set<UUID> here = marked.getOrDefault(scope.targetId(), Set.of());
      List<UUID> members = scope.memberIds().stream().filter(active::contains).toList();
      out.add(
          new RideCount(
              scope.targetId(),
              (int) members.stream().filter(here::contains).count(),
              members.size()));
    }
    return out;
  }

  private Map<UUID, Set<UUID>> marked(
      UUID spaceId, UUID eventId, String target, List<UUID> targetIds) {
    Map<UUID, Set<UUID>> out = new HashMap<>();
    for (HeadcountMapper.Mark mark :
        marks.findMarks(spaceId, eventId, target, targetIds, clock.instant().minus(ROUND))) {
      out.computeIfAbsent(mark.targetId(), key -> new HashSet<>()).add(mark.participantId());
    }
    return out;
  }

  private List<SnapshotRide> published(UUID spaceId, UUID eventId) {
    return rides
        .latestPublication(spaceId, eventId)
        .map(publication -> publication.snapshot().rides())
        .orElse(List.of());
  }

  private Map<UUID, Snapshot.Placement> placements(UUID spaceId, UUID eventId) {
    return groups
        .latestPublication(spaceId, eventId)
        .map(publication -> publication.snapshot().placements())
        .orElse(Map.of());
  }

  private void requireWritable(Scope scope) {
    String status =
        events
            .find(scope.spaceId(), scope.eventId())
            .orElseThrow(HeadcountService::notFound)
            .lifecycleStatus();
    switch (status) {
      case "DRAFT", "ACTIVE" -> {}
      case "ENDED" -> throw new SceneException(ErrorCode.EVENT_ENDED);
      case "ARCHIVED" -> throw new SceneException(ErrorCode.EVENT_ARCHIVED);
      default ->
          throw new SceneException(
              ErrorCode.INVALID_STATE_TRANSITION, Map.of("eventStatus", status));
    }
  }

  static SceneException notFound() {
    return new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
  }
}
