package app.scene.event.checkin;

import app.scene.event.form.RegistrationWindow;
import app.scene.event.lifecycle.EventDays;
import app.scene.event.lifecycle.EventRow;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;

/**
 * The one place that decides whether an ACTIVE event takes check-ins today (#901, DEC-071 Follow-up
 * 2026-12-09). Check-in and cancel open from midnight (event zone) of the first event day and close
 * at midnight after the last one, the same edge as {@link RegistrationWindow#pastEndDate}. An event
 * with no start date never opens; one with no end date never closes by date. The write path refuses
 * with the same reason the summary reports, so the screens never compute the date themselves.
 */
public final class CheckInDay {

  /** The event day has not come yet. */
  public static final String BEFORE_START_DATE = "BEFORE_START_DATE";

  /** The event has no start date, so its day never comes. */
  public static final String NO_START_DATE = "NO_START_DATE";

  /** The last event day is over. */
  public static final String AFTER_END_DATE = "AFTER_END_DATE";

  private CheckInDay() {}

  /**
   * 날마다 도착·귀가 (#1305): for a daily event, the start of today in the event zone. An arrival or a
   * departure recorded before it belongs to an earlier day, so it does not count today and the same
   * current row takes today's record. Null for a whole-event one (수련회, an event without a type):
   * every record counts as it always has.
   */
  public static Instant since(boolean daily, ZoneId zone, Instant now) {
    if (!daily) {
      return null;
    }
    return LocalDate.ofInstant(now, zone).atStartOfDay(zone).toInstant();
  }

  /** {@link #since(boolean, ZoneId, Instant)} of a stored event. */
  public static Instant since(EventRow event, Instant now) {
    return since(event.checkInDaily(), event.zone(), now);
  }

  /** Today's day in the event zone for a daily event, null for a whole-event one (#1305). */
  public static LocalDate day(EventRow event, Instant now) {
    return event.checkInDaily() ? LocalDate.ofInstant(now, event.zone()) : null;
  }

  /**
   * {@link #block(String, LocalDate, LocalDate, ZoneId, Instant)} of a stored event. On days apart
   * (#1324) a day in a gap is {@link #BEFORE_START_DATE} too: nobody comes that day, and {@link
   * #opensOn} names the next event day.
   */
  public static String block(EventRow event, Instant now) {
    return block(
        event.lifecycleStatus(),
        event.startDate(),
        event.endDate(),
        event.days(),
        event.zone(),
        now);
  }

  /** {@link #block(EventRow, Instant)} from the event's status, period, days and zone. */
  public static String block(
      String lifecycleStatus,
      LocalDate startDate,
      LocalDate endDate,
      EventDays days,
      ZoneId zone,
      Instant now) {
    String block = block(lifecycleStatus, startDate, endDate, zone, now);
    if (block != null || !days.apart()) {
      return block;
    }
    return days.contains(LocalDate.ofInstant(now, zone)) ? null : BEFORE_START_DATE;
  }

  /**
   * The day check-ins open: the start date, or on days apart the next event day after a gap
   * (#1324). Null without a start date.
   */
  public static LocalDate opensOn(EventRow event, Instant now) {
    EventDays days = event.days();
    if (!days.apart()) {
      return event.startDate();
    }
    LocalDate next = days.nextOnOrAfter(LocalDate.ofInstant(now, event.zone()));
    return next == null ? event.startDate() : next;
  }

  /**
   * Why an event refuses check-ins for its dates, or null. Only an ACTIVE event is judged here; the
   * other states have their own answer (DEC-071 §6).
   */
  public static String block(
      String lifecycleStatus, LocalDate startDate, LocalDate endDate, ZoneId zone, Instant now) {
    if (!"ACTIVE".equals(lifecycleStatus)) {
      return null;
    }
    if (startDate == null) {
      return NO_START_DATE;
    }
    if (now.isBefore(startDate.atStartOfDay(zone).toInstant())) {
      return BEFORE_START_DATE;
    }
    if (RegistrationWindow.pastEndDate(endDate, zone, now)) {
      return AFTER_END_DATE;
    }
    return null;
  }
}
