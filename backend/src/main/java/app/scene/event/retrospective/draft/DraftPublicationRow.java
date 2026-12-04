package app.scene.event.retrospective.draft;

import java.time.Instant;

/** One schedule publication: when, and its stored snapshot and changes (JSON text). */
public record DraftPublicationRow(Instant publishedAt, String snapshot, String changes) {}
