package app.scene.event.checkin;

import java.time.Instant;

/**
 * Participant's own check-in screen (api.md {@code GET /api/v1/participant/check-in}). {@code code}
 * is set only when {@code status} is {@code AVAILABLE}. {@code departedAt} is the 귀가 time while the
 * departure row is {@code DEPARTED} (DEC-117), otherwise null. No name, phone, or access key.
 */
public record ParticipantCheckIn(
    String status, String code, boolean checkedIn, Instant checkedInAt, Instant departedAt) {

  static final String AVAILABLE = "AVAILABLE";
  static final String ENDED = "ENDED";
  static final String NOT_ELIGIBLE = "NOT_ELIGIBLE";
}
