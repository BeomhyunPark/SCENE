package app.scene.event.lifecycle.param;

import java.time.LocalDate;
import java.util.UUID;

/** Values for one new event row. Status and version are fixed in the statement. */
public final class EventInsert {

  private final UUID id;
  private final UUID spaceId;
  private final String name;
  private final LocalDate startDate;
  private final LocalDate endDate;
  private final String eventDates;
  private final String place;
  private final String eventType;
  private final String timeZone;

  private EventInsert(
      UUID id,
      UUID spaceId,
      String name,
      LocalDate startDate,
      LocalDate endDate,
      String eventDates,
      String place,
      String eventType,
      String timeZone) {
    this.id = id;
    this.spaceId = spaceId;
    this.name = name;
    this.startDate = startDate;
    this.endDate = endDate;
    this.eventDates = eventDates;
    this.place = place;
    this.eventType = eventType;
    this.timeZone = timeZone;
  }

  public static EventInsert of(
      UUID id,
      UUID spaceId,
      String name,
      LocalDate startDate,
      LocalDate endDate,
      String eventDates,
      String place,
      String eventType,
      String timeZone) {
    return new EventInsert(
        id, spaceId, name, startDate, endDate, eventDates, place, eventType, timeZone);
  }

  public UUID getId() {
    return id;
  }

  public UUID getSpaceId() {
    return spaceId;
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

  public String getEventType() {
    return eventType;
  }

  public String getTimeZone() {
    return timeZone;
  }
}
