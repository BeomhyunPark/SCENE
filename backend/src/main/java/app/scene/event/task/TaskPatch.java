package app.scene.event.task;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.UUID;

/**
 * Fields present on one PATCH. A present primary assignee replaces the stored one; null clears it
 * and, unless secondaries are also sent, the secondaries too. A present secondary list replaces the
 * stored one (#834). A present status has already been limited to {@code CANCELLED}. A present date
 * may be null, which clears it. The date range is checked after merging with the stored row. A
 * present description may be null, which clears it. A present star is true or false (#1138).
 */
public record TaskPatch(
    boolean titlePresent,
    String title,
    boolean primaryPresent,
    UUID primaryAssigneeUserId,
    boolean secondariesPresent,
    List<UUID> secondaryAssigneeUserIds,
    boolean statusPresent,
    String status,
    boolean startDatePresent,
    LocalDate startDate,
    boolean dueDatePresent,
    LocalDate dueDate,
    boolean startTimePresent,
    LocalTime startTime,
    boolean dueTimePresent,
    LocalTime dueTime,
    boolean descriptionPresent,
    String description,
    boolean starredPresent,
    boolean starred) {}
