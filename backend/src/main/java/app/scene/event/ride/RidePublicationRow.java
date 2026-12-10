package app.scene.event.ride;

import java.time.Instant;
import java.util.UUID;

/** A stored ride publication with the snapshot as JSON text. */
public record RidePublicationRow(
    UUID publicationId,
    long boardVersion,
    String snapshot,
    Instant publishedAt,
    String publishedByDisplayName) {}
