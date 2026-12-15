package app.scene.event.form;

import app.scene.event.lifecycle.EventLocation;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;

/**
 * The one place that decides whether a form takes applications now (DEC-095). The stored "신청 받기"
 * switch wins toward closed; the optional period only narrows it. Computed per request from the
 * server clock, so a restart or a stopped server never leaves a stale state behind. The event
 * closes it too (DEC-109): an ended or archived event, or one whose end date has passed, takes no
 * applications and no edits whatever the switches say. Days end at midnight in the event's own zone
 * and times go out with its offset (DEC-131).
 */
public final class RegistrationWindow {

  /** Seconds are always zero because times are stored to the minute. */
  private static final DateTimeFormatter WIRE =
      DateTimeFormatter.ofPattern("uuuu-MM-dd'T'HH:mm:ssXXX");

  /** {@code OPEN} takes applications. {@code SCHEDULED} waits for its opening time. */
  public enum State {
    OPEN,
    SCHEDULED,
    CLOSED
  }

  private RegistrationWindow() {}

  public static State state(boolean accepting, Instant opensAt, Instant closesAt, Instant now) {
    if (!accepting) {
      return State.CLOSED;
    }
    if (closesAt != null && !now.isBefore(closesAt)) {
      return State.CLOSED;
    }
    if (opensAt != null && now.isBefore(opensAt)) {
      return State.SCHEDULED;
    }
    return State.OPEN;
  }

  public static State state(FormRow form, Instant now) {
    return state(form.acceptingApplications(), form.opensAt(), form.closesAt(), now);
  }

  public static boolean open(FormRow form, Instant now) {
    return state(form, now) == State.OPEN;
  }

  /** The form's own state, closed when the event is (DEC-109). */
  public static State state(State formState, EventLocation event, Instant now) {
    return eventClosed(event, now) ? State.CLOSED : formState;
  }

  public static State state(FormRow form, EventLocation event, Instant now) {
    return state(state(form, now), event, now);
  }

  /** Ended, archived, or past its end date. */
  public static boolean eventClosed(EventLocation event, Instant now) {
    return ended(event.lifecycleStatus()) || pastEndDate(event.endDate(), event.zone(), now);
  }

  public static boolean ended(String lifecycleStatus) {
    return "ENDED".equals(lifecycleStatus) || "ARCHIVED".equals(lifecycleStatus);
  }

  /** True from midnight (event zone) after the last event day. No end date never passes. */
  public static boolean pastEndDate(LocalDate endDate, ZoneId zone, Instant now) {
    return endDate != null && !now.isBefore(endDate.plusDays(1).atStartOfDay(zone).toInstant());
  }

  /**
   * Applicants may change their application: an event that has not ended (DRAFT or ACTIVE, DEC-111
   * §2) before its end date passes, with the "신청 수정 받기" switch on. The registration period is not
   * used (DEC-095 §6).
   */
  public static boolean editsOpen(EventLocation event, boolean acceptingEdits, Instant now) {
    return !ended(event.lifecycleStatus())
        && acceptingEdits
        && !pastEndDate(event.endDate(), event.zone(), now);
  }

  /** Wire form with the event zone's offset ({@code +09:00} in Seoul), or null. */
  public static String wire(Instant time, ZoneId zone) {
    return time == null ? null : WIRE.format(time.atZone(zone));
  }
}
