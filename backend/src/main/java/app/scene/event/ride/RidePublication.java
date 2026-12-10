package app.scene.event.ride;

import java.time.Instant;
import java.util.UUID;

/** The latest ride publication of an event with its snapshot read back. */
public record RidePublication(
    UUID publicationId,
    long boardVersion,
    Instant publishedAt,
    String publishedByDisplayName,
    RideSnapshot snapshot) {}
