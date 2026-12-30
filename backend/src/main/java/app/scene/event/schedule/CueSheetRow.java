package app.scene.event.schedule;

/**
 * One {@code schedule_cue_sheets} row (DEC-177). {@code cues} and {@code started} are the stored
 * JSON text.
 */
public record CueSheetRow(String cues, String started, int version) {}
