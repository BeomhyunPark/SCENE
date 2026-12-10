package app.scene.event.copy;

import app.scene.event.EventType;
import java.time.LocalDate;

/** Parsed body of a copy. The period is required: it is what the copied dates move to. */
record CopyRequest(
    String name,
    LocalDate startDate,
    LocalDate endDate,
    String place,
    EventType eventType,
    boolean groups,
    boolean rooms) {}
