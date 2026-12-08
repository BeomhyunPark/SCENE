package app.scene.event.task;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.UUID;

/**
 * Fields present on one PATCH. A present assignee may be null, which clears it. A present status
 * has already been limited to {@code CANCELLED}. A present date may be null, which clears it. The
 * date range is checked after merging with the stored row. A present time may be null, which clears
 * it. A cleared date clears its time when the time is absent (#833).
 */
public record TaskPatch(
    boolean titlePresent,
    String title,
    boolean assigneePresent,
    UUID assigneeUserId,
    boolean statusPresent,
    String status,
    boolean startDatePresent,
    LocalDate startDate,
    boolean dueDatePresent,
    LocalDate dueDate,
    boolean startTimePresent,
    LocalTime startTime,
    boolean dueTimePresent,
    LocalTime dueTime) {}
