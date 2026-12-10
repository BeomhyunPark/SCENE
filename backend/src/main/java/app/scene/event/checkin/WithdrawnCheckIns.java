package app.scene.event.checkin;

import app.scene.common.audit.AuditActions;
import app.scene.common.audit.AuditLogRepository;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/**
 * Cancels the arrival check-in of a participant an operator withdraws (#915, DEC-071 Follow-up,
 * DEC-084 Follow-up). It runs inside the withdraw transaction, which already holds the event row
 * lock and has checked the event is {@code DRAFT} or {@code ACTIVE}, so it reads no event state and
 * no date: the withdraw decides. The rows are those of an operator cancel ({@code checkins} {@code
 * CANCELLED}, a {@code checkin_logs} {@code CANCELLED} row, audit {@code CHECKIN_CANCELLED}) with
 * the fixed {@link #REASON} and a server key {@code withdraw:<uuid>}, so the history tells it apart
 * from a desk cancel. A restore does not bring the check-in back.
 */
@Component
public class WithdrawnCheckIns {

  /** The cancel reason stored with the check-in; never the withdraw's own reason. */
  public static final String REASON = "신청 취소로 함께 취소";

  static final String KEY_PREFIX = "withdraw:";

  private final CheckInRepository checkIns;
  private final AuditLogRepository auditLogs;
  private final JsonMapper json;
  private final DepartureService departures;

  public WithdrawnCheckIns(
      CheckInRepository checkIns,
      AuditLogRepository auditLogs,
      JsonMapper json,
      DepartureService departures) {
    this.checkIns = checkIns;
    this.auditLogs = auditLogs;
    this.json = json;
    this.departures = departures;
  }

  /**
   * Cancels the participant's check-in when it is {@code CHECKED_IN}. Returns the arrival time it
   * cancelled, empty when there was nothing to cancel.
   */
  public Optional<Instant> cancel(
      UUID spaceId, UUID eventId, UUID participantId, UUID actorId, Instant at) {
    return cancel(spaceId, eventId, participantId, actorId, at, REASON, KEY_PREFIX);
  }

  /**
   * The same cancel with another {@code reason} and server key prefix, for other server-side
   * cancels such as {@link CheckInReset} (#916). The caller holds the event row lock.
   */
  public Optional<Instant> cancel(
      UUID spaceId,
      UUID eventId,
      UUID participantId,
      UUID actorId,
      Instant at,
      String reason,
      String keyPrefix) {
    CheckIn current = checkIns.findByParticipant(spaceId, eventId, participantId).orElse(null);
    if (current == null || !current.checkedIn()) {
      return Optional.empty();
    }
    UUID checkInId = current.checkInId();
    // A departure never outlives its arrival (#964, DEC-117): it goes first, with the same reason.
    departures.cancelWithArrival(spaceId, eventId, participantId, actorId, at, reason, keyPrefix);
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
        keyPrefix + UUID.randomUUID(),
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
    return Optional.of(current.checkedInAt());
  }
}
