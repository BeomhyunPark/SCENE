package app.scene.event.lifecycle;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.UUID;

/**
 * {@code startDate} and {@code endDate} are the first and last event days, or null, in the event's
 * zone {@code timeZone} (DEC-131).
 */
public record EventRow(
    UUID id,
    UUID spaceId,
    String lifecycleStatus,
    int lifecycleVersion,
    LocalDate startDate,
    LocalDate endDate,
    String timeZone) {

  public ZoneId zone() {
    return EventZone.of(timeZone);
  }
}
