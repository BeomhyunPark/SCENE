package app.scene.event.checkin;

import app.scene.common.audit.AuditActions;
import app.scene.common.audit.AuditLogRepository;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/**
 * Cancels every current check-in of an event when its dates change (#916, DEC-092 Follow-up
 * 2026-12-10; the start-date change of #919 is meant to reuse it). An arrival recorded for the old
 * dates no longer stands. Each one is cancelled the way a desk cancel is (DEC-071 §4): {@code
 * checkins} turns {@code CANCELLED}, a {@code checkin_logs} {@code CANCELLED} row with the caller's
 * reason and a server key {@code reset:<uuid>}, and audit {@code CHECKIN_CANCELLED}. Nothing is
 * deleted, so the history keeps the arrival and its cancel.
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
  private final AuditLogRepository auditLogs;
  private final JsonMapper json;

  public CheckInReset(CheckInRepository checkIns, AuditLogRepository auditLogs, JsonMapper json) {
    this.checkIns = checkIns;
    this.auditLogs = auditLogs;
    this.json = json;
  }

  /** Participants whose check-in is {@code CHECKED_IN} now. */
  public int countCheckedIn(UUID spaceId, UUID eventId) {
    return checkIns.checkedInIds(spaceId, eventId, null).size();
  }

  /** Cancels every {@code CHECKED_IN} row of the event with {@code reason}. Returns how many. */
  public int cancelAll(UUID spaceId, UUID eventId, UUID actorId, String reason, Instant at) {
    List<UUID> participants = checkIns.checkedInIds(spaceId, eventId, null);
    for (UUID participantId : participants) {
      CheckIn current =
          checkIns
              .findByParticipant(spaceId, eventId, participantId)
              .orElseThrow(() -> new IllegalStateException("checked-in row disappeared"));
      UUID checkInId = current.checkInId();
      if (!checkIns.markCancelled(spaceId, eventId, checkInId, reason, actorId, at)) {
        throw new IllegalStateException("locked check-in row changed");
      }
      checkIns.saveLog(
          spaceId,
          eventId,
          checkInId,
          participantId,
          CheckIn.CANCELLED,
          null,
          reason,
          KEY_PREFIX + UUID.randomUUID(),
          actorId,
          at);
      Map<String, Object> detail = new LinkedHashMap<>();
      detail.put("checkInId", checkInId.toString());
      detail.put("participantId", participantId.toString());
      detail.put("method", null);
      detail.put("reason", reason);
      auditLogs.save(
          spaceId,
          eventId,
          actorId,
          AuditActions.CHECKIN_CANCELLED,
          json.writeValueAsString(detail),
          at);
    }
    return participants.size();
  }
}
