package app.scene.event.lifecycle;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.UUID;

/**
 * Event detail columns. Period, place, and type stay off {@link EventLocation} so access checks do
 * not take them. The space name is the event's organization name (#387). {@code timeZone} is the
 * event's IANA zone (DEC-131). {@code checkInDaily} is 날마다 도착·귀가 (#1305).
 */
public record EventProfile(
    UUID eventId,
    String name,
    String lifecycleStatus,
    int lifecycleVersion,
    LocalDate startDate,
    LocalDate endDate,
    String place,
    String eventType,
    UUID spaceId,
    String spaceName,
    String timeZone,
    boolean checkInDaily) {

  public ZoneId zone() {
    return EventZone.of(timeZone);
  }
}
