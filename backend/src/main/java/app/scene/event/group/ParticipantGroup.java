package app.scene.event.group;

import app.scene.event.headcount.HeadcountViews.Count;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * {@code GET /api/v1/participant/group} (DEC-072 §6, DEC-083). {@code group} is set only for {@code
 * ASSIGNED}. {@code rosterVisible} is whether this reader sees the roster: always for a leader or
 * deputy of the group in the latest publication (deputy since #1303), the event switch for other
 * members, false unless {@code ASSIGNED}. {@code members} is set only when {@code rosterVisible}.
 * {@code leader} is the 조장 mark alone. {@code leaderView} is set for the 조장 and the 부조장. No phone
 * anywhere in this response.
 */
public record ParticipantGroup(
    String status,
    Instant publishedAt,
    MyGroup group,
    boolean leader,
    boolean rosterVisible,
    List<Mate> members,
    LeaderView leaderView) {

  static final String NOT_PUBLISHED = "NOT_PUBLISHED";
  static final String UNASSIGNED = "UNASSIGNED";
  static final String ASSIGNED = "ASSIGNED";
  static final String NOT_ELIGIBLE = "NOT_ELIGIBLE";

  /** Not checked in and not a leader in the latest publication (DEC-110): nothing else is set. */
  static final String BEFORE_CHECK_IN = "BEFORE_CHECK_IN";

  static ParticipantGroup empty(String status, Instant publishedAt) {
    return new ParticipantGroup(status, publishedAt, null, false, false, null, null);
  }

  /** {@code deputies} is the 부조장 (DEC-112), names only and 0–1 like {@code leaders}. */
  public record MyGroup(String name, List<LeaderName> leaders, List<LeaderName> deputies) {}

  public record LeaderName(String name) {}

  /** A roster entry: these keys only (DEC-083 §1, {@code deputy} DEC-112). */
  public record Mate(
      String name, String cohort, String gender, boolean leader, boolean deputy, boolean me) {}

  /**
   * What a leader sees of their group. {@code slots} is the group board's slot list, or null when
   * the form has no setup. {@code headcount} is 인원 확인 of the group (DEC-176).
   */
  public record LeaderView(
      long activeCount,
      long checkedInCount,
      List<BoardSlot> slots,
      List<LeaderMember> members,
      Count headcount) {}

  /**
   * One member in the leader view. {@code room} is the member's room in the latest room
   * publication, or null. {@code me} marks the reader, the 조장 or the 부조장 (#1303).
   */
  public record LeaderMember(
      UUID participantId,
      String name,
      String cohort,
      String gender,
      boolean leader,
      boolean deputy,
      CheckInState checkIn,
      Attendance attendance,
      Room room,
      Instant applicationRevisedAt,
      boolean me) {}

  /**
   * The same meaning as the participant check-in screen's {@code checkedIn} and time. {@code
   * departedAt} (#964, DEC-117) is when the desk recorded the member leaving, null while checked
   * out of nothing: not checked in, or no current departure record.
   */
  public record CheckInState(boolean checkedIn, Instant checkedInAt, Instant departedAt) {}

  /**
   * {@code type} is FULL, PARTIAL or WORSHIP_ONLY. {@code arrivalSlotId} and {@code
   * departureSlotId} are set only for a RANGE-mode partial attendee. {@code slotIds} follow the
   * group board (null is unknown or no slots). {@code lodgingNights} are night numbers from 1, an
   * empty list for no night, and null when unknown.
   */
  public record Attendance(
      String type,
      String arrivalSlotId,
      String departureSlotId,
      List<String> slotIds,
      List<Integer> lodgingNights) {}

  /** A published room: name and location note only (DEC-085 §10). */
  public record Room(String name, String locationNote) {}
}
