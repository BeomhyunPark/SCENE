package app.scene.event.checkin;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * The family check-in QR (DEC-135, api.md {@code GET /api/v1/participant/check-in/family}). {@code
 * status} and {@code code} follow the person QR; {@code members} are the family's people with a
 * {@code SUBMITTED} application, oldest first, by id (the names are in {@code home.family}).
 */
public record ParticipantFamilyCheckIn(String status, String code, List<Member> members) {

  /** One family member's arrival and 귀가 now ({@code departedAt} as in the person QR). */
  public record Member(
      UUID participantId, boolean checkedIn, Instant checkedInAt, Instant departedAt) {}
}
