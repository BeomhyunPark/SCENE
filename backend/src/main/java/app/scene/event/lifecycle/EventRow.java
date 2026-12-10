package app.scene.event.lifecycle;

import java.time.LocalDate;
import java.util.UUID;

/** {@code startDate} and {@code endDate} are the first and last event days, or null. */
public record EventRow(
    UUID id,
    UUID spaceId,
    String lifecycleStatus,
    int lifecycleVersion,
    LocalDate startDate,
    LocalDate endDate) {}
