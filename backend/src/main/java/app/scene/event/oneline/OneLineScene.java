package app.scene.event.oneline;

import app.scene.event.lifecycle.EventRow;
import app.scene.event.ride.RideLane;
import app.scene.event.ride.RideRow;
import app.scene.event.room.RoomRow;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * One event as 참가자 빠른 수정 reads it (DEC-179): the people with a submitted application, how 참석 is
 * asked, and the vehicles and rooms the operator may change. {@code rides} and {@code rooms} are
 * null when the feature is off or the operator may not change them.
 */
record OneLineScene(
    UUID spaceId,
    EventRow event,
    AttendanceForm form,
    List<Member> members,
    List<RideRow> rides,
    Map<UUID, Map<RideLane, UUID>> riding,
    List<RoomRow> rooms,
    Map<String, String> genderLabels) {

  /** {@code group} is null without a group or for an operator who may not see the board. */
  record Member(
      UUID participantId,
      String name,
      String cohort,
      String group,
      String genderOptionId,
      UUID roomId) {

    /** {@code 88 김하늘 · 1조}. */
    String title() {
      return (cohort == null ? "" : cohort + " ") + name + (group == null ? "" : " · " + group);
    }
  }

  Member member(UUID participantId) {
    return members.stream()
        .filter(member -> member.participantId().equals(participantId))
        .findFirst()
        .orElse(null);
  }

  RideRow ride(UUID rideId) {
    return rides == null || rideId == null
        ? null
        : rides.stream().filter(ride -> ride.rideId().equals(rideId)).findFirst().orElse(null);
  }

  RoomRow room(UUID roomId) {
    return rooms == null || roomId == null
        ? null
        : rooms.stream().filter(room -> room.roomId().equals(roomId)).findFirst().orElse(null);
  }

  /** The person's ride in {@code lane}, or null. */
  RideRow riding(UUID participantId, RideLane lane) {
    return ride(riding.getOrDefault(participantId, Map.of()).get(lane));
  }

  /** People with a submitted application by the ride or room they are in. */
  Map<UUID, Integer> taken() {
    Map<UUID, Integer> taken = new HashMap<>();
    for (Member member : members) {
      riding
          .getOrDefault(member.participantId(), Map.of())
          .values()
          .forEach(ride -> taken.merge(ride, 1, Integer::sum));
      if (member.roomId() != null) {
        taken.merge(member.roomId(), 1, Integer::sum);
      }
    }
    return taken;
  }
}
