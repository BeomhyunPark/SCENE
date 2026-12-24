package app.scene.event.application;

import app.scene.event.capacity.CapacityViews;
import java.util.UUID;

/**
 * Response of a public submit (DEC-078). {@code revised} is true when the phone already had an
 * application and the number matched, so the submit became an edit. The session token travels in
 * the cookie only. {@code completionNotice} is the form's plain-text notice at submit time, or null
 * (#406). {@code restored} is true when the phone's application had been withdrawn and the matching
 * number brought it back (DEC-084 §5); {@code revised} is then true as well. {@code seat} is null
 * when the person holds a seat, else their place in line (DEC-158).
 */
public record SubmittedApplication(
    UUID applicationId,
    UUID participantId,
    int revision,
    boolean revised,
    String completionNotice,
    boolean restored,
    CapacityViews.ParticipantSeat seat) {

  /** A seated application: {@code seat} is null (DEC-158). */
  public SubmittedApplication(
      UUID applicationId,
      UUID participantId,
      int revision,
      boolean revised,
      String completionNotice,
      boolean restored) {
    this(applicationId, participantId, revision, revised, completionNotice, restored, null);
  }

  /** The same with the seat the person holds now. */
  SubmittedApplication withSeat(CapacityViews.ParticipantSeat next) {
    return new SubmittedApplication(
        applicationId, participantId, revision, revised, completionNotice, restored, next);
  }
}
