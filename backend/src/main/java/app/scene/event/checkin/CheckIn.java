package app.scene.event.checkin;

import java.time.Instant;
import java.util.UUID;

/**
 * Check-in object of api.md. Also the stored row joined with operator display names. Operator
 * references are {@code users.id} and the display name only (DEC-060).
 */
public record CheckIn(
    UUID checkInId,
    UUID participantId,
    String status,
    String method,
    Instant checkedInAt,
    UUID checkedInByUserId,
    String checkedInByDisplayName,
    Instant cancelledAt,
    UUID cancelledByUserId,
    String cancelledByDisplayName,
    String cancelReason) {

  static final String CHECKED_IN = "CHECKED_IN";
  static final String CANCELLED = "CANCELLED";

  boolean checkedIn() {
    return CHECKED_IN.equals(status);
  }

  /**
   * Checked in on the day that starts at {@code since} (#1305); with {@code since} null, the same
   * as {@link #checkedIn()}.
   */
  boolean checkedInSince(Instant since) {
    return checkedIn() && !otherDay(since);
  }

  /** Recorded on an earlier day of a daily event (#1305). */
  boolean otherDay(Instant since) {
    return since != null && checkedInAt.isBefore(since);
  }
}
