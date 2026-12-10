package app.scene.support;

import java.time.LocalDate;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * Marks participants a test inserted by SQL as arrived. Participants see their own group and room
 * only after the arrival check-in (DEC-110), so a test about what they see there checks them in
 * first. The row is a manual check-in by a member of the space; QR and manual check-in are covered
 * by {@code CheckInHttpIT}.
 */
public final class CheckIns {

  /** A first event day already reached on any clock this suite runs on. */
  public static final LocalDate DAY_REACHED = LocalDate.of(2026, 1, 1);

  private CheckIns() {}

  /**
   * Check-in and cancel open on the first event day (#901). Gives an event with no start date one
   * that has already come, so a test that is not about the date can check in through the API.
   */
  public static void dayReached(JdbcTemplate jdbc, UUID eventId) {
    jdbc.update(
        "UPDATE events SET start_date = ? WHERE id = ? AND start_date IS NULL",
        DAY_REACHED,
        eventId);
  }

  public static void arrive(JdbcTemplate jdbc, UUID spaceId, UUID eventId, UUID... participantIds) {
    for (UUID participantId : participantIds) {
      jdbc.update(
          """
          INSERT INTO checkins (
            id, space_id, event_id, participant_id, status, method, checked_in_at, checked_in_by)
          VALUES (?, ?, ?, ?, 'CHECKED_IN', 'MANUAL', now(),
                  (SELECT user_id FROM members WHERE space_id = ? ORDER BY role = 'OWNER' DESC
                   LIMIT 1))
          ON CONFLICT (space_id, event_id, participant_id) DO UPDATE
            SET status = 'CHECKED_IN', cancelled_at = NULL, cancelled_by = NULL,
                cancel_reason = NULL
          """,
          UUID.randomUUID(),
          spaceId,
          eventId,
          participantId,
          spaceId);
    }
  }
}
