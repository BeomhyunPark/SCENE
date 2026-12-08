package app.scene.event.task;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** List item. Checklist is the done/total summary. Item rows stay on the detail. */
public record TaskListItem(
    UUID taskId,
    String title,
    String status,
    List<TaskAssignee> assignees,
    Checklist checklist,
    int version,
    LocalDate startDate,
    LocalDate dueDate) {

  public record Checklist(int done, int total) {}
}
