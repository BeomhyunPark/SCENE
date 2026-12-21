package app.scene.event.copy;

import app.scene.event.EventType;
import app.scene.event.lifecycle.EventDays;
import java.time.LocalDate;

/**
 * Parsed body of a copy. The period is required: it is what the copied dates move to. {@code days}
 * is null unless the body lists {@code dates} (#1324).
 */
record CopyRequest(
    String name,
    LocalDate startDate,
    LocalDate endDate,
    EventDays days,
    String place,
    EventType eventType,
    boolean groups,
    boolean rooms) {}
