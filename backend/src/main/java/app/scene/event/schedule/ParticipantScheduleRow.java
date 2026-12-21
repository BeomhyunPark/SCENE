package app.scene.event.schedule;

import app.scene.event.lifecycle.EventDays;
import app.scene.event.lifecycle.EventZone;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.UUID;

/**
 * The participant read in one statement: the event period and the latest publication's time and
 * snapshot ({@code null} before the first publication). {@code eventId} is never null, so an event
 * without a period or publication still maps to a row instead of {@code null}. {@code timeZone} is
 * the event's zone (DEC-131).
 */
public record ParticipantScheduleRow(
    UUID eventId,
    LocalDate startDate,
    LocalDate endDate,
    Instant publishedAt,
    String snapshot,
    String timeZone,
    String eventDates) {

  /** The event days (#1324). */
  public EventDays days() {
    return EventDays.of(startDate, endDate, eventDates);
  }

  public ZoneId zone() {
    return EventZone.of(timeZone);
  }
}
