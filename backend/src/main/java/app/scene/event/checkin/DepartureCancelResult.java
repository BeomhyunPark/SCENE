package app.scene.event.checkin;

/** Departure cancel body. {@code result} is {@code CANCELLED} or {@code ALREADY_CANCELLED}. */
public record DepartureCancelResult(String result, Departure departure) {}
