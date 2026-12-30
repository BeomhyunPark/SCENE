package app.scene.event.schedule;

import java.util.UUID;

/**
 * One {@code schedule_choices} row (DEC-189). {@code choices} is the stored JSON text; {@code
 * running} whether the event still takes changes.
 */
public record ScheduleChoicesRow(
    UUID itemId, boolean open, String choices, int version, boolean running) {}
