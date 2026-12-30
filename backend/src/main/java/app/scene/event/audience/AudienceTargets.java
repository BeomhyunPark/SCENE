package app.scene.event.audience;

import app.scene.event.audience.mapper.AudienceQueryMapper;
import app.scene.event.group.GroupRepository;
import app.scene.event.group.Snapshot;
import app.scene.event.ride.RideRepository;
import app.scene.event.room.RoomRepository;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * Who the picked audience types of a notice reach (DEC-178). Groups, rides and rooms are those of
 * the latest publication, the same one the participant screens show, so a person moved by a new
 * publication changes sides with it. Take one {@link Lookup} per request: it reads a publication
 * only when an audience names its type, and once.
 */
@Component
public class AudienceTargets {

  private final AudienceQueryMapper queries;
  private final GroupRepository groups;
  private final RideRepository rides;
  private final RoomRepository rooms;

  public AudienceTargets(
      AudienceQueryMapper queries,
      GroupRepository groups,
      RideRepository rides,
      RoomRepository rooms) {
    this.queries = queries;
    this.groups = groups;
    this.rides = rides;
    this.rooms = rooms;
  }

  /**
   * One published group, ride or room and its members. {@code leg} is a ride's {@code OUTBOUND} or
   * {@code RETURN}, null for the rest.
   */
  public record Target(UUID id, String name, String leg, List<UUID> memberIds) {}

  public Lookup lookup(UUID spaceId, UUID eventId) {
    return new Lookup(spaceId, eventId);
  }

  /** The event's targets, read when first asked for. For one request on one thread. */
  public final class Lookup {

    private final UUID spaceId;
    private final UUID eventId;
    private final Map<AudienceType, List<Target>> targets = new EnumMap<>(AudienceType.class);
    private Set<UUID> active;
    private Set<UUID> leaders;
    private Set<UUID> unpaid;

    private Lookup(UUID spaceId, UUID eventId) {
      this.spaceId = spaceId;
      this.eventId = eventId;
    }

    /** Targets of a type with ids in board order; empty before its first publication. */
    public List<Target> targets(AudienceType type) {
      return targets.computeIfAbsent(type, this::load);
    }

    /** Active participants (a {@code SUBMITTED} application). */
    public Set<UUID> active() {
      if (active == null) {
        active = new LinkedHashSet<>(queries.findActiveIds(spaceId, eventId));
      }
      return active;
    }

    /** Leaders of the latest group publication. */
    public Set<UUID> leaders() {
      if (leaders == null) {
        leaders = groups.publishedLeaderIds(spaceId, eventId);
      }
      return leaders;
    }

    /** Active participants who owe the 회비 and are not confirmed as paid. None with 회비 off. */
    public Set<UUID> unpaid() {
      if (unpaid == null) {
        unpaid = new HashSet<>(queries.findUnpaidIds(spaceId, eventId));
      }
      return unpaid;
    }

    /** Whether a picked entry holds the participant. Active is the caller's check. */
    boolean picks(Audience.Entry entry, UUID participantId) {
      return people(entry).contains(participantId);
    }

    /** Active participants inside the audience, each once, in id order. */
    public List<UUID> participantIds(Audience audience) {
      if (!audience.includesParticipants()) {
        return List.of();
      }
      if (audience.has(AudienceType.ALL)) {
        return new ArrayList<>(active());
      }
      Set<UUID> people = new HashSet<>();
      for (Audience.Entry entry : audience.entries()) {
        people.addAll(people(entry));
      }
      if (people.isEmpty()) {
        return List.of();
      }
      return active().stream().filter(people::contains).toList();
    }

    private Set<UUID> people(Audience.Entry entry) {
      AudienceType type = entry.known();
      if (type == AudienceType.LEADERS) {
        return leaders();
      }
      if (type == AudienceType.UNPAID) {
        return unpaid();
      }
      if (type == null || !type.hasIds()) {
        return Set.of();
      }
      Set<UUID> out = new HashSet<>();
      for (Target target : targets(type)) {
        if (entry.ids().contains(target.id())) {
          out.addAll(target.memberIds());
        }
      }
      return out;
    }

    private List<Target> load(AudienceType type) {
      return switch (type) {
        case GROUP ->
            groups
                .latestPublication(spaceId, eventId)
                .map(
                    publication ->
                        publication.snapshot().groups().stream()
                            .map(
                                group ->
                                    new Target(
                                        group.groupId(),
                                        group.name(),
                                        null,
                                        group.members().stream()
                                            .map(Snapshot.SnapshotMember::participantId)
                                            .toList()))
                            .toList())
                .orElse(List.of());
        case RIDE ->
            rides
                .latestPublication(spaceId, eventId)
                .map(
                    publication ->
                        publication.snapshot().rides().stream()
                            // A participant's own car (DEC-170) is a few people, not a vehicle.
                            .filter(ride -> !ride.byDriver())
                            .map(
                                ride ->
                                    new Target(
                                        ride.rideId(),
                                        ride.name(),
                                        ride.lane().leg(),
                                        ride.memberIds()))
                            .toList())
                .orElse(List.of());
        case ROOM ->
            rooms
                .latestPublication(spaceId, eventId)
                .map(
                    publication ->
                        publication.snapshot().rooms().stream()
                            .map(
                                room ->
                                    new Target(room.roomId(), room.name(), null, room.memberIds()))
                            .toList())
                .orElse(List.of());
        default -> List.of();
      };
    }
  }
}
