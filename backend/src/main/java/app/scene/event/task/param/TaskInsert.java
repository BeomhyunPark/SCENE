package app.scene.event.task.param;

import java.time.LocalDate;
import java.util.UUID;

/** Values for one new task row. Status and version are fixed in the statement. */
public final class TaskInsert {

  private final UUID id;
  private final UUID spaceId;
  private final UUID eventId;
  private final String title;
  private final LocalDate startDate;
  private final LocalDate dueDate;
  private final String description;

  private TaskInsert(
      UUID id,
      UUID spaceId,
      UUID eventId,
      String title,
      LocalDate startDate,
      LocalDate dueDate,
      String description) {
    this.id = id;
    this.spaceId = spaceId;
    this.eventId = eventId;
    this.title = title;
    this.startDate = startDate;
    this.dueDate = dueDate;
    this.description = description;
  }

  public static TaskInsert of(
      UUID id,
      UUID spaceId,
      UUID eventId,
      String title,
      LocalDate startDate,
      LocalDate dueDate,
      String description) {
    return new TaskInsert(id, spaceId, eventId, title, startDate, dueDate, description);
  }

  public UUID getId() {
    return id;
  }

  public UUID getSpaceId() {
    return spaceId;
  }

  public UUID getEventId() {
    return eventId;
  }

  public String getTitle() {
    return title;
  }

  public LocalDate getStartDate() {
    return startDate;
  }

  public LocalDate getDueDate() {
    return dueDate;
  }

  public String getDescription() {
    return description;
  }
}
