package app.scene.event.task;

import com.fasterxml.jackson.annotation.JsonFormat;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.UUID;

/**
 * List item. Checklist is the done/total summary. Item rows stay on the detail. {@code starred} is
 * the one importance mark (#1138); the screen orders by it.
 */
public record TaskListItem(
    UUID taskId,
    String title,
    String status,
    List<TaskAssignee> assignees,
    Checklist checklist,
    int version,
    LocalDate startDate,
    LocalDate dueDate,
    @JsonFormat(pattern = "HH:mm") LocalTime startTime,
    @JsonFormat(pattern = "HH:mm") LocalTime dueTime,
    boolean starred) {

  public record Checklist(int done, int total) {}
}
