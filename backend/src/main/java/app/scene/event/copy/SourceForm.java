package app.scene.event.copy;

import java.util.UUID;

/** The source form: its id, setup, start notice and completion notice. */
public record SourceForm(UUID id, String setup, String startNotice, String completionNotice) {}
