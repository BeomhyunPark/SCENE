package app.scene.event.printout;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * {@code GET …/printout}: the latest group and room publications with what a paper copy needs. A
 * missing publication has {@code publishedAt} null and an empty list. Withdrawn people are left
 * out. {@code phoneLast4} is null for everyone without effective {@code PARTICIPANT_CONTACT_READ}
 * ({@code contactIncluded} false).
 */
public record Printout(Groups groups, Rooms rooms) {

  public record Groups(
      Instant publishedAt, boolean contactIncluded, List<Group> groups) {}

  public record Group(UUID groupId, String name, List<Member> members) {}

  /** {@code room} is the published room name, or null. */
  public record Member(
      UUID participantId,
      String name,
      String cohort,
      String gender,
      String room,
      String phoneLast4,
      boolean leader,
      boolean deputy) {}

  public record Rooms(Instant publishedAt, List<Room> rooms) {}

  public record Room(UUID roomId, String name, String locationNote, List<RoomMember> members) {}

  /** {@code group} is the published group name, or null. */
  public record RoomMember(UUID participantId, String name, String group) {}
}
