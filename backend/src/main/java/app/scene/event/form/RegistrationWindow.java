package app.scene.event.form;

import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;

/**
 * The one place that decides whether a form takes applications now (DEC-095). The stored "신청 받기"
 * switch wins toward closed; the optional period only narrows it. Computed per request from the
 * server clock, so a restart or a stopped server never leaves a stale state behind.
 */
public final class RegistrationWindow {

  /** Times are shown in the event zone. Every event is in Asia/Seoul for now. */
  public static final ZoneId ZONE = ZoneId.of("Asia/Seoul");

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

  /** {@code +09:00} wire form, or null. */
  public static String wire(Instant time) {
    return time == null ? null : WIRE.format(time.atZone(ZONE));
  }
}
