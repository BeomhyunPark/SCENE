package app.scene.event.lifecycle;

import java.time.LocalDate;
import java.util.UUID;

/**
 * Event row resolved from {@code eventId} alone. Routes do not take {@code spaceId}. {@code
 * endDate} is the last event day, or null.
 */
public record EventLocation(
    UUID id,
    UUID spaceId,
    String name,
    String lifecycleStatus,
    int lifecycleVersion,
    LocalDate endDate) {}
