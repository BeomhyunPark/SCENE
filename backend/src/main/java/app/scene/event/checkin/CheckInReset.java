package app.scene.event.checkin;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * Cancels every current check-in of an event when its dates change (#916, DEC-092 Follow-up
 * 2026-12-10). This is the one place for "the event's arrivals no longer stand"; the start-date
 * change of #919 (DEC-111) reuses {@link #cancelAll}. An arrival recorded for the old dates no
 * longer stands. Each one is cancelled through {@link WithdrawnCheckIns} (#915), so the rows are
 * those of a desk cancel (DEC-071 §4): {@code checkins} {@code CANCELLED}, a {@code checkin_logs}
 * {@code CANCELLED} row with the caller's reason and a server key {@code reset:<uuid>}, and audit
 * {@code CHECKIN_CANCELLED}. Nothing is deleted, so the history keeps the arrival and its cancel.
 *
 * <p>The caller holds the event row lock (check-in and desk cancel take it too), has checked the
 * event may be written, and runs this in its own transaction.
 */
@Component
public class CheckInReset {

  /** The reason stored on each cancel when the event dates move. */
  public static final String DATES_CHANGED = "행사 날짜 변경";

  static final String KEY_PREFIX = "reset:";

  private final CheckInRepository checkIns;
  private final WithdrawnCheckIns cancels;

  public CheckInReset(CheckInRepository checkIns, WithdrawnCheckIns cancels) {
    this.checkIns = checkIns;
    this.cancels = cancels;
  }

  /** Participants whose check-in is {@code CHECKED_IN} now. */
  public int countCheckedIn(UUID spaceId, UUID eventId) {
    return checkIns.checkedInIds(spaceId, eventId, null).size();
  }

  /** Cancels every {@code CHECKED_IN} row of the event with {@code reason}. Returns how many. */
  public int cancelAll(UUID spaceId, UUID eventId, UUID actorId, String reason, Instant at) {
    List<UUID> participants = checkIns.checkedInIds(spaceId, eventId, null);
    int cancelled = 0;
    for (UUID participantId : participants) {
      if (cancels
          .cancel(spaceId, eventId, participantId, actorId, at, reason, KEY_PREFIX)
          .isPresent()) {
        cancelled++;
      }
    }
    return cancelled;
  }
}
