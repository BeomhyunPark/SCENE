package app.scene.event.lifecycle;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.UUID;

/**
 * Event row resolved from {@code eventId} alone. Routes do not take {@code spaceId}. {@code
 * endDate} is the last event day, or null. {@code timeZone} is the event's IANA zone (DEC-131).
 */
public record EventLocation(
    UUID id,
    UUID spaceId,
    String name,
    String lifecycleStatus,
    int lifecycleVersion,
    LocalDate endDate,
    String timeZone) {

  /** The zone the event's dates and times are in (DEC-131). */
  public ZoneId zone() {
    return EventZone.of(timeZone);
  }
}
