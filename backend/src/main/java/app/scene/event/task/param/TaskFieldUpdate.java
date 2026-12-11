package app.scene.event.task.param;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.UUID;

/**
 * Title, status, dates, description, and star written together; assignees are their own rows
 * (#834). {@code versionDelta} is 0 when the write does not change task state (title, dates,
 * description, or star only), and 1 when assignee or status does.
 */
public final class TaskFieldUpdate {

  private final UUID spaceId;
  private final UUID eventId;
  private final UUID taskId;
  private final String title;
  private final String status;
  private final LocalDate startDate;
  private final LocalDate dueDate;
  private final LocalTime startTime;
  private final LocalTime dueTime;
  private final String description;
  private final boolean starred;
  private final int versionDelta;

  private TaskFieldUpdate(
      UUID spaceId,
      UUID eventId,
      UUID taskId,
      String title,
      String status,
      LocalDate startDate,
      LocalDate dueDate,
      LocalTime startTime,
      LocalTime dueTime,
      String description,
      boolean starred,
      int versionDelta) {
    this.spaceId = spaceId;
    this.eventId = eventId;
    this.taskId = taskId;
    this.title = title;
    this.status = status;
    this.startDate = startDate;
    this.dueDate = dueDate;
    this.startTime = startTime;
    this.dueTime = dueTime;
    this.description = description;
    this.starred = starred;
    this.versionDelta = versionDelta;
  }

  public static TaskFieldUpdate of(
      UUID spaceId,
      UUID eventId,
      UUID taskId,
      String title,
      String status,
      LocalDate startDate,
      LocalDate dueDate,
      LocalTime startTime,
      LocalTime dueTime,
      String description,
      boolean starred,
      int versionDelta) {
    return new TaskFieldUpdate(
        spaceId,
        eventId,
        taskId,
        title,
        status,
        startDate,
        dueDate,
        startTime,
        dueTime,
        description,
        starred,
        versionDelta);
  }

  public UUID getSpaceId() {
    return spaceId;
  }

  public UUID getEventId() {
    return eventId;
  }

  public UUID getTaskId() {
    return taskId;
  }

  public String getTitle() {
    return title;
  }

  public String getStatus() {
    return status;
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

  public int getVersionDelta() {
    return versionDelta;
  }
}
