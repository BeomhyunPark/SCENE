package app.scene.event.trash;

import java.time.Instant;
import java.util.UUID;

/** An event row read with or without {@code deleted_at}, for trash, restore and purge. */
public record TrashedEventRow(
    UUID id,
    UUID spaceId,
    String name,
    String lifecycleStatus,
    Instant deletedAt,
    UUID deletedBy) {}
