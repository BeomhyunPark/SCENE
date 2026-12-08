package app.scene.event.task;

import com.fasterxml.jackson.annotation.JsonFormat;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.UUID;

/** List item. Checklist is the done/total summary. Item rows stay on the detail. */
public record TaskListItem(
    UUID taskId,
    String title,
    String status,
    UUID assigneeUserId,
    String assigneeDisplayName,
    Checklist checklist,
    int version,
    LocalDate startDate,
    LocalDate dueDate,
    @JsonFormat(pattern = "HH:mm") LocalTime startTime,
    @JsonFormat(pattern = "HH:mm") LocalTime dueTime) {

  public record Checklist(int done, int total) {}
}
