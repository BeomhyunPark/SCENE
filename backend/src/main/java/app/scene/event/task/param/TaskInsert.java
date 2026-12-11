package app.scene.event.task.param;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.UUID;

/** Values for one new task row. Status and version are fixed in the statement. */
public final class TaskInsert {

  private final UUID id;
  private final UUID spaceId;
  private final UUID eventId;
  private final String title;
  private final LocalDate startDate;
  private final LocalDate dueDate;
  private final LocalTime startTime;
  private final LocalTime dueTime;
  private final String description;
  private final boolean starred;

  private TaskInsert(
      UUID id,
      UUID spaceId,
      UUID eventId,
      String title,
      LocalDate startDate,
      LocalDate dueDate,
      LocalTime startTime,
      LocalTime dueTime,
      String description,
      boolean starred) {
    this.id = id;
    this.spaceId = spaceId;
    this.eventId = eventId;
    this.title = title;
    this.startDate = startDate;
    this.dueDate = dueDate;
    this.startTime = startTime;
    this.dueTime = dueTime;
    this.description = description;
    this.starred = starred;
  }

  public static TaskInsert of(
      UUID id,
      UUID spaceId,
      UUID eventId,
      String title,
      LocalDate startDate,
      LocalDate dueDate,
      LocalTime startTime,
      LocalTime dueTime,
      String description,
      boolean starred) {
    return new TaskInsert(
        id, spaceId, eventId, title, startDate, dueDate, startTime, dueTime, description, starred);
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

  public LocalTime getStartTime() {
    return startTime;
  }

  public LocalTime getDueTime() {
    return dueTime;
  }

  public String getDescription() {
    return description;
  }

  public boolean isStarred() {
    return starred;
  }
}
