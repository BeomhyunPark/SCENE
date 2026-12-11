package app.scene.event.task;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.UUID;

/** One list row. Checklist counts are computed. Item rows and assignees are not loaded. */
public record TaskListRow(
    UUID taskId,
    String title,
    String status,
    int version,
    int done,
    int total,
    LocalDate startDate,
    LocalDate dueDate,
    LocalTime startTime,
    LocalTime dueTime,
    boolean starred) {}
