package app.scene.event.checkin;

import java.time.Instant;
import java.util.UUID;

/**
 * Departure object of api.md "떠남" (#964, DEC-113). The stored row joined with operator display
 * names, the same shape as {@link CheckIn}. Operator references are {@code users.id} and the
 * display name only (DEC-060).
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
    String cancelReason) {

  static final String DEPARTED = "DEPARTED";
  static final String CANCELLED = "CANCELLED";

  boolean departed() {
    return DEPARTED.equals(status);
  }
}
