package app.scene.event.headcount;

import java.util.List;
import java.util.UUID;

/** Response bodies of the 인원 확인 paths (api.md "인원 확인"). */
public final class HeadcountViews {

  private HeadcountViews() {}

  /**
   * The people this reader counts and who is here. {@code name} is the vehicle's or the group's.
   * {@code sections} are the groups of the latest group publication in board order; people without
   * a group come last with {@code name} null.
   */
  public record Headcount(String name, int present, int total, List<Section> sections) {}

  public record Section(String name, List<Member> members) {}

  /**
   * {@code notArrived} is only for a group count: nobody at the desk has checked this member in
   * while others of the group are. No phone.
   */
  public record Member(
      UUID participantId, String name, String cohort, boolean present, boolean notArrived) {}

  /** The numbers on the button that opens a group's count. */
  public record Count(int present, int total) {}

  /** The numbers of one vehicle. */
  public record RideCount(UUID rideId, int present, int total) {}

  /** The phone of one person who is not here yet, or null when they gave none. */
  public record Contact(String phone) {}

  /** The 담당 of a vehicle after a change, or null. */
  public record Lead(UUID rideId, UUID participantId) {}
}
