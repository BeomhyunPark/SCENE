package app.scene.event.copy;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.UUID;

/** One task of the source event: what is copied, not who did it. */
public record SourceTask(
    UUID id,
    String title,
    String description,
    LocalDate startDate,
    LocalDate dueDate,
    LocalTime startTime,
    LocalTime dueTime,
    boolean starred) {}
