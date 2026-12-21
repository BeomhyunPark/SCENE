package app.scene.event.checkin;

import java.time.Instant;
import java.util.UUID;

/**
 * Departure object of api.md "귀가" (#964, DEC-117). The stored row joined with operator display
 * names, the same shape as {@link CheckIn}. Operator references are {@code users.id} and the
 * display name only (DEC-060). {@code pickedUpBy} is 데려간 사람 (#1229, DEC-133), free text or null; a
 * cancelled row keeps the value it had.
 */
public record Departure(
    UUID departureId,
    UUID participantId,
    String status,
    String method,
    Instant departedAt,
    UUID departedByUserId,
    String departedByDisplayName,
    Instant cancelledAt,
    UUID cancelledByUserId,
    String cancelledByDisplayName,
    String cancelReason,
    String pickedUpBy) {

  static final String DEPARTED = "DEPARTED";
  static final String CANCELLED = "CANCELLED";

  boolean departed() {
    return DEPARTED.equals(status);
  }

  /** Departed on the day that starts at {@code since} (#1305); null {@code since} is any day. */
  boolean departedSince(Instant since) {
    return departed() && !otherDay(since);
  }

  /** Recorded on an earlier day of a daily event (#1305). */
  boolean otherDay(Instant since) {
    return since != null && departedAt.isBefore(since);
  }
}
