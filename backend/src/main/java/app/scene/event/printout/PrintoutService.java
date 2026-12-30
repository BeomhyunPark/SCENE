package app.scene.event.printout;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.permission.Permission;
import app.scene.common.permission.PermissionEvaluator;
import app.scene.event.group.GroupRepository;
import app.scene.event.group.MemberRow;
import app.scene.event.group.Publication;
import app.scene.event.group.Snapshot;
import app.scene.event.lifecycle.EventAccessGate;
import app.scene.event.lifecycle.EventLocation;
import app.scene.event.printout.Printout.Group;
import app.scene.event.printout.Printout.Groups;
import app.scene.event.printout.Printout.Member;
import app.scene.event.printout.Printout.Ride;
import app.scene.event.printout.Printout.Rides;
import app.scene.event.printout.Printout.Room;
import app.scene.event.printout.Printout.RoomMember;
import app.scene.event.printout.Printout.Rooms;
import app.scene.event.ride.RidePublication;
import app.scene.event.ride.RideRepository;
import app.scene.event.ride.RideSnapshot;
import app.scene.event.room.RoomPublication;
import app.scene.event.room.RoomRepository;
import app.scene.event.room.RoomSnapshot;
import app.scene.space.EventUserPermissionRepository;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The print sheets (J11, #960). Needs effective {@code PARTICIPANT_READ} or an active space owner
 * or admin. Reads only the latest group, room and ride publications (never the working copy) and
 * drops people who are not active, so a withdrawn application is not on paper. The phone is cut to
 * its last four digits here and only with effective {@code PARTICIPANT_CONTACT_READ}. Reads write
 * no audit row. Not blocked by the event state.
 */
@Service
public class PrintoutService {

  private final EventAccessGate gate;
  private final GroupRepository groups;
  private final RoomRepository rooms;
  private final RideRepository rides;
  private final EventUserPermissionRepository permissions;

  public PrintoutService(
      EventAccessGate gate,
      GroupRepository groups,
      RoomRepository rooms,
      RideRepository rides,
      EventUserPermissionRepository permissions) {
    this.gate = gate;
    this.groups = groups;
    this.rooms = rooms;
    this.rides = rides;
    this.permissions = permissions;
  }

  @Transactional(readOnly = true)
  public Printout read(UUID actorId, UUID eventId) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!allows(opened, actorId, Permission.PARTICIPANT_READ)
        && !opened.membership().seesEveryEvent()) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    UUID spaceId = opened.location().spaceId();
    boolean contact = allows(opened, actorId, Permission.PARTICIPANT_CONTACT_READ);
    Optional<Publication> groupPublication = groups.latestPublication(spaceId, eventId);
    Optional<RoomPublication> roomPublication = rooms.latestPublication(spaceId, eventId);
    Optional<RidePublication> ridePublication = rides.latestPublication(spaceId, eventId);

    Set<UUID> ids = new LinkedHashSet<>();
    groupPublication.ifPresent(
        p ->
            p.snapshot()
                .groups()
                .forEach(g -> g.members().forEach(m -> ids.add(m.participantId()))));
    roomPublication.ifPresent(p -> p.snapshot().rooms().forEach(r -> ids.addAll(r.memberIds())));
    ridePublication.ifPresent(p -> p.snapshot().rides().forEach(r -> ids.addAll(r.memberIds())));
    Map<UUID, MemberRow> active = new HashMap<>();
    for (MemberRow row : groups.memberRows(spaceId, eventId, List.copyOf(ids))) {
      active.put(row.participantId(), row);
    }
    Map<UUID, String> roomOf = new HashMap<>();
    roomPublication.ifPresent(
        p ->
            p.snapshot()
                .rooms()
                .forEach(r -> r.memberIds().forEach(id -> roomOf.put(id, r.name()))));
    Map<UUID, String> groupOf = new HashMap<>();
    groupPublication.ifPresent(
        p ->
            p.snapshot()
                .groups()
                .forEach(g -> g.members().forEach(m -> groupOf.put(m.participantId(), g.name()))));

    return new Printout(
        groupsOf(groupPublication, active, roomOf, contact),
        roomsOf(roomPublication, active, groupOf),
        ridesOf(ridePublication, active, groupOf));
  }

  private Groups groupsOf(
      Optional<Publication> publication,
      Map<UUID, MemberRow> active,
      Map<UUID, String> roomOf,
      boolean contact) {
    if (publication.isEmpty()) {
      return new Groups(null, contact, List.of());
    }
    List<Group> out = new ArrayList<>();
    for (Snapshot.SnapshotGroup group : publication.get().snapshot().groups()) {
      List<Member> members = new ArrayList<>();
      for (Snapshot.SnapshotMember member : group.members()) {
        MemberRow row = active.get(member.participantId());
        if (row == null) {
          continue;
        }
        members.add(
            new Member(
                row.participantId(),
                row.name(),
                row.cohort(),
                row.genderLabel(),
                roomOf.get(row.participantId()),
                contact ? lastFour(row.phone()) : null,
                member.leader(),
                member.deputy()));
      }
      out.add(new Group(group.groupId(), group.name(), members));
    }
    return new Groups(publication.get().publishedAt(), contact, out);
  }

  private Rooms roomsOf(
      Optional<RoomPublication> publication,
      Map<UUID, MemberRow> active,
      Map<UUID, String> groupOf) {
    if (publication.isEmpty()) {
      return new Rooms(null, List.of());
    }
    List<Room> out = new ArrayList<>();
    for (RoomSnapshot.SnapshotRoom room : publication.get().snapshot().rooms()) {
      out.add(
          new Room(
              room.roomId(),
              room.name(),
              room.locationNote(),
              membersOf(room.memberIds(), active, groupOf)));
    }
    return new Rooms(publication.get().publishedAt(), out);
  }

  private Rides ridesOf(
      Optional<RidePublication> publication,
      Map<UUID, MemberRow> active,
      Map<UUID, String> groupOf) {
    if (publication.isEmpty()) {
      return new Rides(null, List.of());
    }
    List<Ride> out =
        publication.get().snapshot().rides().stream()
            .filter(ride -> !ride.byDriver() && !ride.lane().flight())
            .sorted(Comparator.comparingInt(ride -> ride.lane().rank()))
            .map(ride -> rideOf(ride, active, groupOf))
            .toList();
    return new Rides(publication.get().publishedAt(), out);
  }

  private Ride rideOf(
      RideSnapshot.SnapshotRide ride, Map<UUID, MemberRow> active, Map<UUID, String> groupOf) {
    return new Ride(
        ride.rideId(),
        ride.lane().leg(),
        ride.name(),
        ride.meetingPoint(),
        ride.departureDay(),
        ride.departureTime(),
        membersOf(ride.memberIds(), active, groupOf));
  }

  private static List<RoomMember> membersOf(
      List<UUID> ids, Map<UUID, MemberRow> active, Map<UUID, String> groupOf) {
    return ids.stream()
        .map(active::get)
        .filter(Objects::nonNull)
        .map(
            row ->
                new RoomMember(row.participantId(), row.name(), groupOf.get(row.participantId())))
        .toList();
  }

  /** The last four digits of a phone text, or null when it has fewer than four. */
  static String lastFour(String phone) {
    if (phone == null) {
      return null;
    }
    String digits = phone.replaceAll("\\D", "");
    return digits.length() < 4 ? null : digits.substring(digits.length() - 4);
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
}
