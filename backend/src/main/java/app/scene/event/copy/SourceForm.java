package app.scene.event.copy;

import java.util.UUID;

/** The source form: its id, setup and completion notice. */
public record SourceForm(UUID id, String setup, String completionNotice) {}
