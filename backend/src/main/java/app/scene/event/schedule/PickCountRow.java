package app.scene.event.schedule;

import java.util.UUID;

/** Seats taken of one choice (DEC-189). */
public record PickCountRow(UUID choiceId, int picked) {}
