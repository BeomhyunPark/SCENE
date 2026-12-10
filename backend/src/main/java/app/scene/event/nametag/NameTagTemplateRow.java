package app.scene.event.nametag;

import java.time.Instant;

/** Stored template joined with the writer's display name. {@code document} is the JSON text. */
public record NameTagTemplateRow(
    String document, int version, Instant updatedAt, String updatedByDisplayName) {}
