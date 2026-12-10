package app.scene.event.group;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Stored content of one publication (DEC-072 §1): groups in board order, and per group the
 * participant ids of its active members at publication time with their leader and deputy marks. No
 * name, phone, or answer.
 */
public record Snapshot(List<SnapshotGroup> groups) {

  public static final Snapshot EMPTY = new Snapshot(List.of());

  /** Where each participant of the snapshot is. */
  public Map<UUID, Placement> placements() {
    Map<UUID, Placement> out = new HashMap<>();
    for (SnapshotGroup group : groups) {
      for (SnapshotMember member : group.members()) {
        out.put(member.participantId(), new Placement(group, member.leader(), member.deputy()));
      }
    }
    return out;
  }

  public record SnapshotGroup(
      UUID groupId, String name, int sortOrder, List<SnapshotMember> members) {}

  /** {@code deputy} (DEC-112) is absent from older publications and reads as false. */
  public record SnapshotMember(UUID participantId, boolean leader, boolean deputy) {

    /** Reads a stored member; a missing {@code deputy} (before DEC-112) is false. */
    @JsonCreator
    static SnapshotMember read(
        @JsonProperty("participantId") UUID participantId,
        @JsonProperty("leader") boolean leader,
        @JsonProperty("deputy") Boolean deputy) {
      return new SnapshotMember(participantId, leader, Boolean.TRUE.equals(deputy));
    }
  }

  public record Placement(SnapshotGroup group, boolean leader, boolean deputy) {}
}
