package app.scene.event.entry;

import java.util.UUID;

/** One stored code. */
public record EntryRow(UUID eventId, UUID spaceId, String code) {}
