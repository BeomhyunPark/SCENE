package app.scene.event.checkin;

import app.scene.event.application.ArrivalRoster;
import java.time.Instant;
import java.time.LocalDate;

/**
 * {@code total} counts participants with a SUBMITTED application. A cancelled check-in is open.
 * {@code arrival} (E4 #456) is null when the form has no slot; otherwise the not-checked-in people
 * by standing at {@code asOf}. {@code overdue} equals the meal counts' {@code missing} for {@code
 * nextMeal}, and {@code overdue + coming + passed + unknown = notCheckedIn}.
 *
 * <p>{@code dateBlock} (#901) is {@link CheckInDay#block}: why an ACTIVE event refuses check-ins
 * today ({@code BEFORE_START_DATE}, {@code NO_START_DATE} or {@code AFTER_END_DATE}), or null. It
 * is the same value the write path refuses with, so the screen does not judge the date itself.
 * {@code departure} (#964) is never null.
 *
 * <p>{@code day} (#1305) is today in the event zone when the event takes arrivals and departures
 * day by day; then every count is today's. Null for a whole-event event.
 */
public record CheckInSummary(
    String eventStatus,
    LocalDate startDate,
    String dateBlock,
    long total,
    long checkedIn,
    long notCheckedIn,
    Arrival arrival,
    Departure departure,
    LocalDate day) {

  /**
   * Departure (#964, DEC-117) over the people checked in now: {@code departed} have a departure
   * record, {@code due} leave early, their leave day is today or past, and have none yet.
   */
  public record Departure(long departed, long due) {}

  public record Arrival(
      Instant asOf,
      ArrivalRoster.Slot nextMeal,
      long overdue,
      long coming,
      long passed,
      long unknown) {}
}
