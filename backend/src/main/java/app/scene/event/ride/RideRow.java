package app.scene.event.ride;

import java.time.LocalTime;
import java.util.UUID;

/** One stored vehicle of the working copy. Null fields are "not set". */
public record RideRow(
    UUID rideId,
    String leg,
    String name,
    String meetingPoint,
    Integer departureDay,
    LocalTime departureTime,
    Integer capacity,
    String driverNote,
    int sortOrder,
    int version) {}
