package app.scene.event.oneline;

import java.util.List;
import java.util.UUID;
import tools.jackson.databind.JsonNode;

/** Bodies of 참가자 빠른 수정 (DEC-179, api.md "참가자 빠른 수정"). */
public final class OneLineViews {

  private OneLineViews() {}

  /**
   * What a line would change. Nothing is saved. With a {@code question} there are no {@code people}
   * yet: the screen shows the choices and sends the chosen one's {@code next} as the next body.
   * {@code message} is one sentence about what could not be read, or null.
   */
  public record Preview(String message, Question question, List<PersonChange> people) {}

  public record Question(String text, List<Choice> choices) {}

  public record Choice(String label, Next next) {}

  /**
   * The next body: the line again with who a name means ({@code text}, {@code picks}), which calls
   * the model, or what was already read ({@code wants}), which does not.
   */
  public record Next(String text, List<Pick> picks, List<Want> wants) {}

  /** {@code word} of the line means this participant. */
  public record Pick(String word, UUID participantId) {}

  /**
   * What the line asks for one person, read once. {@code from} and {@code to} are moment ids or a
   * day's id ({@code d2}) when the slot of that day is still open; {@code askFrom} and {@code
   * askTo} say the line gave no day.
   */
  public record Want(
      UUID participantId,
      boolean notComing,
      boolean whole,
      String from,
      boolean askFrom,
      String to,
      boolean askTo,
      List<RideWant> rides,
      RoomWant room) {}

  /**
   * {@code to} is RIDE, NONE (out of the vehicle) or OWN_CAR. {@code leg} is null when the line
   * does not say which way; {@code rideId} is null until the written {@code name} is matched.
   */
  public record RideWant(String to, String leg, String name, UUID rideId) {}

  /** {@code off} takes the person out of the room; otherwise {@code name}, then {@code roomId}. */
  public record RoomWant(boolean off, String name, UUID roomId) {}

  /**
   * One person's rows. {@code withdraw}: they do not come, the screen offers 신청 취소 for {@code
   * applicationId} and {@code note} says what they leave.
   */
  public record PersonChange(
      UUID participantId,
      UUID applicationId,
      String name,
      String cohort,
      String group,
      boolean withdraw,
      String note,
      List<Row> rows) {}

  /**
   * One line of the preview. {@code kind} is ATTENDANCE, RIDE or ROOM. {@code after} is null when
   * it stays as it is. {@code blocked} says why it cannot be applied; {@code warning} is only told.
   * {@code changes} go back as they are to apply the row.
   */
  public record Row(
      String kind,
      String label,
      String before,
      String after,
      String blocked,
      String warning,
      List<Change> changes) {}

  /**
   * One stored change, in either direction. ANSWERS: {@code applicationId}, {@code
   * expectedRevision} and the {@code answers} that differ. RIDE: {@code leg}, {@code kind}, {@code
   * from} and {@code to}. ROOM: {@code from} and {@code to}. Null ids are 미배정.
   */
  public record Change(
      String type,
      UUID participantId,
      UUID applicationId,
      Integer expectedRevision,
      List<Answer> answers,
      String leg,
      String kind,
      UUID from,
      UUID to) {

    static final String ANSWERS = "ANSWERS";
    static final String RIDE = "RIDE";
    static final String ROOM = "ROOM";

    static Change answers(UUID participantId, UUID applicationId, int revision, List<Answer> set) {
      return new Change(
          ANSWERS, participantId, applicationId, revision, set, null, null, null, null);
    }

    static Change ride(UUID participantId, String leg, String kind, UUID from, UUID to) {
      return new Change(RIDE, participantId, null, null, null, leg, kind, from, to);
    }

    static Change room(UUID participantId, UUID from, UUID to) {
      return new Change(ROOM, participantId, null, null, null, null, null, from, to);
    }
  }

  /** {@code value} null removes the answer. A JSON null read from a body is the same. */
  public record Answer(UUID fieldId, JsonNode value) {

    public Answer {
      value = value == null || value.isNull() ? null : value;
    }
  }

  /**
   * After saving. {@code undo} are the changes that put everything back, sent the same way. {@code
   * ridesUnpublished} and {@code roomsUnpublished}: that board was published before and now
   * differs.
   */
  public record Applied(List<Change> undo, boolean ridesUnpublished, boolean roomsUnpublished) {}

  public record Availability(boolean available) {}
}
