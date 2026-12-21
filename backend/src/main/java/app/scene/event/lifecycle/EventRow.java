package app.scene.event.lifecycle;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.UUID;

/**
 * {@code startDate} and {@code endDate} are the first and last event days, or null, in the event's
 * zone {@code timeZone} (DEC-131). {@code checkInDaily} is 날마다 도착·귀가 (#1305): one arrival and one
 * departure per person on each event day instead of one for the whole event.
 */
public record EventRow(
    UUID id,
    UUID spaceId,
    String lifecycleStatus,
    int lifecycleVersion,
    LocalDate startDate,
    LocalDate endDate,
    String timeZone,
    boolean checkInDaily,
    String eventDates) {

  /** The event days (#1324). */
  public EventDays days() {
    return EventDays.of(startDate, endDate, eventDates);
  }

  public ZoneId zone() {
    return EventZone.of(timeZone);
  }
}
