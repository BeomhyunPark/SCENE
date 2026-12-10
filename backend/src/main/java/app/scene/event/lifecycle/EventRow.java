package app.scene.event.lifecycle;

import java.time.LocalDate;
import java.util.UUID;

/** {@code startDate} is the first event day, or null. */
public record EventRow(
    UUID id, UUID spaceId, String lifecycleStatus, int lifecycleVersion, LocalDate startDate) {}
