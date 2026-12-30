package app.scene.event.schedule;

import java.util.UUID;

/** How many choices an item holds, for the board (DEC-189). */
public record ChoiceCountRow(UUID itemId, int choices) {}
