package app.scene.event.checkin;

/** Departure record body. {@code result} is {@code DEPARTED} or {@code ALREADY_DEPARTED}. */
public record DepartureResult(String result, CheckInParticipant participant, Departure departure) {}
