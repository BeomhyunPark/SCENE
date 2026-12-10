package app.scene.event.lifecycle;

import app.scene.common.audit.AuditActions;
import app.scene.common.audit.AuditLogRepository;
import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.event.checkin.CheckInReset;
import app.scene.event.form.RegistrationWindow;
import java.time.Instant;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/**
 * An ACTIVE event whose start date moves past today goes back to DRAFT (DEC-111 §7, #919). ACTIVE
 * means the on-site days have begun; once the first day is in the future again it is not. The
 * check-ins taken for the old dates no longer stand and are all cancelled through {@link
 * CheckInReset} (user decision 2026-12-10), so a save that would cancel any needs {@code
 * "confirmCheckInReset": true}, otherwise {@code 409 CONFIRMATION_REQUIRED} with {@code
 * checkedInCount}. The registration switches stay as they are.
 *
 * <p>Used by every save that changes the event period: the period {@code PATCH} and the same-length
 * date shift (#916). The caller holds the event row lock, calls {@link #requireConfirmed} before
 * its first write, then {@link #apply} in the same transaction.
 */
@Component
public class DraftReturn {

  /** {@code cause} of the audit line written here. The migration of #917 uses its own. */
  public static final String START_DATE_MOVED = "START_DATE_MOVED";

  private final EventRepository events;
  private final CheckInReset checkInReset;
  private final AuditLogRepository auditLogs;
  private final JsonMapper json;

  public DraftReturn(
      EventRepository events,
      CheckInReset checkInReset,
      AuditLogRepository auditLogs,
      JsonMapper json) {
    this.events = events;
    this.checkInReset = checkInReset;
    this.auditLogs = auditLogs;
    this.json = json;
  }

  /**
   * True when storing {@code newStart} sends the event back: it is ACTIVE, the start date changes,
   * and the new one is missing or after today (event zone). A save that keeps the start date, or
   * leaves it on or before today, does not touch the state.
   */
  public static boolean returns(
      String lifecycleStatus, LocalDate currentStart, LocalDate newStart, Instant now) {
    if (!"ACTIVE".equals(lifecycleStatus) || Objects.equals(currentStart, newStart)) {
      return false;
    }
    return newStart == null || newStart.isAfter(LocalDate.ofInstant(now, RegistrationWindow.ZONE));
  }

  /** Refuses before any write when check-ins would be cancelled without the caller's consent. */
  public void requireConfirmed(UUID spaceId, UUID eventId, boolean confirmCheckInReset) {
    int checkedIn = checkInReset.countCheckedIn(spaceId, eventId);
    if (checkedIn > 0 && !confirmCheckInReset) {
      throw new SceneException(
          ErrorCode.CONFIRMATION_REQUIRED, Map.of("checkedInCount", checkedIn));
    }
  }

  /**
   * Moves the event to DRAFT with {@code lifecycle_version + 1}, cancels every check-in with the
   * date-change reason, and writes audit {@code EVENT_RETURNED_TO_DRAFT}. Returns how many
   * check-ins were cancelled.
   */
  public int apply(
      UUID spaceId,
      UUID eventId,
      UUID actorId,
      int lifecycleVersion,
      LocalDate fromStart,
      LocalDate toStart,
      Instant now) {
    if (events.updateStatus(spaceId, eventId, lifecycleVersion, "DRAFT") != 1) {
      throw new IllegalStateException("locked event changed its lifecycle");
    }
    int cancelled =
        checkInReset.cancelAll(spaceId, eventId, actorId, CheckInReset.DATES_CHANGED, now);
    Map<String, Object> startDate = new LinkedHashMap<>();
    startDate.put("from", fromStart == null ? null : fromStart.toString());
    startDate.put("to", toStart == null ? null : toStart.toString());
    Map<String, Object> detail = new LinkedHashMap<>();
    detail.put("cause", START_DATE_MOVED);
    detail.put("startDate", startDate);
    detail.put("cancelledCheckIns", cancelled);
    auditLogs.save(
        spaceId,
        eventId,
        actorId,
        AuditActions.EVENT_RETURNED_TO_DRAFT,
        json.writeValueAsString(detail),
        now);
    return cancelled;
  }
}
