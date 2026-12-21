package app.scene.event.group;

import java.util.List;
import java.util.UUID;

/**
 * {@code participants[]} item of the group board. No phone and no access key. {@code newcomer} is
 * care information: it stays on this operator board and never reaches participant reads. {@code
 * slotIds} are the board's {@code slots} the participant attends, in slot order: every slot for a
 * full attendee, the chosen ones otherwise, and null when unknown (no MEALS answer) or when the
 * board has no slots. {@code position} orders members within the group (smaller first, not
 * necessarily consecutive) and is null when unassigned. {@code applicationId} is the latest
 * SUBMITTED application, so every screen opens the same 신청 상세 (I6 #348). {@code deputy} is the 부조장
 * mark (DEC-112), one per group at most and never the leader. {@code staff} is true when the
 * participant answered 교사·스태프 to 구분 (#1303): they may lead, and auto assign leaves them where they
 * are.
 */
public record BoardParticipant(
    UUID participantId,
    UUID applicationId,
    String name,
    String cohort,
    Gender gender,
    String attendance,
    String middleGroup,
    String cell,
    Boolean newcomer,
    UUID groupId,
    boolean leader,
    boolean deputy,
    Integer position,
    UUID publishedGroupId,
    boolean publishedLeader,
    boolean publishedDeputy,
    List<String> slotIds,
    boolean staff) {

  /** The GENDER answer: the option id and the option's current label. */
  public record Gender(String optionId, String label) {}
}
