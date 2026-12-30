package app.scene.event.schedule;

import java.util.UUID;

/** How many cues an item's sheet holds, for the board (DEC-177). */
public record CueCountRow(UUID itemId, int cues) {}
