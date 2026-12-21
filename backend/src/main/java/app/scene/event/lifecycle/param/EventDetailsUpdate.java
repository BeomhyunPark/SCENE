package app.scene.event.lifecycle.param;

import java.time.LocalDate;
import java.util.UUID;

/**
 * Name, period, place, and time zone of one event (#252, DEC-131). Lifecycle status and version
 * stay on the lifecycle commands; the type is set only at create.
 */
public final class EventDetailsUpdate {

  private final UUID spaceId;
  private final UUID eventId;
  private final String name;
  private final LocalDate startDate;
  private final LocalDate endDate;
  private final String eventDates;
  private final String place;
  private final String timeZone;

  private EventDetailsUpdate(
      UUID spaceId,
      UUID eventId,
      String name,
      LocalDate startDate,
      LocalDate endDate,
      String eventDates,
      String place,
      String timeZone) {
    this.spaceId = spaceId;
    this.eventId = eventId;
    this.name = name;
    this.startDate = startDate;
    this.endDate = endDate;
    this.eventDates = eventDates;
    this.place = place;
    this.timeZone = timeZone;
  }

  public static EventDetailsUpdate of(
      UUID spaceId,
      UUID eventId,
      String name,
      LocalDate startDate,
      LocalDate endDate,
      String eventDates,
      String place,
      String timeZone) {
    return new EventDetailsUpdate(
        spaceId, eventId, name, startDate, endDate, eventDates, place, timeZone);
  }

  public UUID getSpaceId() {
    return spaceId;
  }

  public UUID getEventId() {
    return eventId;
  }

  public String getName() {
    return name;
  }

  public LocalDate getStartDate() {
    return startDate;
  }

  public LocalDate getEndDate() {
    return endDate;
  }

  /** {@code events.event_dates} as {@code {2027-01-09,...}}, null for every day (#1324). */
  public String getEventDates() {
    return eventDates;
  }

  public String getPlace() {
    return place;
  }

  public String getTimeZone() {
    return timeZone;
  }
}
