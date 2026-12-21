package app.scene.event;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/**
 * One item on the space event list. Absent period, place, and type are null. {@code dates} is
 * {@link EventDetail#dates}.
 */
public record EventListItem(
    UUID eventId,
    String name,
    String lifecycleStatus,
    LocalDate startDate,
    LocalDate endDate,
    String place,
    EventType eventType,
    List<LocalDate> dates) {}
