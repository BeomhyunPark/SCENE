package app.scene.event.schedule;

import java.util.UUID;

/** An item's {@link ScheduleChoicesRow} with what one participant picked, null for nothing. */
public record OwnChoiceRow(
    UUID itemId, boolean open, String choices, int version, boolean running, UUID pickedId) {}
