package app.scene.event.lifecycle.param;

import java.time.LocalDate;
import java.util.UUID;

/**
 * Name, period, and place of one event (#252). Lifecycle status and version stay on the lifecycle
 * commands; the type is set only at create.
 */
public final class EventDetailsUpdate {

  private final UUID spaceId;
  private final UUID eventId;
  private final String name;
  private final LocalDate startDate;
  private final LocalDate endDate;
  private final String place;

  private EventDetailsUpdate(
      UUID spaceId,
      UUID eventId,
      String name,
      LocalDate startDate,
      LocalDate endDate,
      String place) {
    this.spaceId = spaceId;
    this.eventId = eventId;
    this.name = name;
    this.startDate = startDate;
    this.endDate = endDate;
    this.place = place;
  }

  public static EventDetailsUpdate of(
      UUID spaceId,
      UUID eventId,
      String name,
      LocalDate startDate,
      LocalDate endDate,
      String place) {
    return new EventDetailsUpdate(spaceId, eventId, name, startDate, endDate, place);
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

  public String getPlace() {
    return place;
  }
}
