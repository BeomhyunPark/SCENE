package app.scene.event.task;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/**
 * Fields present on one PATCH. A present assignee list replaces the stored one; an empty list
 * clears it (#834). A present status has already been limited to {@code CANCELLED}. A present date
 * may be null, which clears it. The date range is checked after merging with the stored row.
 */
public record TaskPatch(
    boolean titlePresent,
    String title,
    boolean assigneesPresent,
    List<UUID> assigneeUserIds,
    boolean statusPresent,
    String status,
    boolean startDatePresent,
    LocalDate startDate,
    boolean dueDatePresent,
    LocalDate dueDate) {}
