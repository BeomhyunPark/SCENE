package app.scene.event.trash;

import java.time.Instant;
import java.util.UUID;

/** One trash line: name and the moment it is deleted for good. */
public record TrashedEventItem(UUID eventId, String name, Instant deletedAt, Instant purgeAt) {}
