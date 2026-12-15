package app.scene.event.home;

/**
 * The participant's newest {@code checkin_logs.seq} and newest application revision, or null.
 * {@code fee} (DEC-132) is the fee settings version plus the participant's own fee row version, or
 * null while the event has no fee settings; both only grow, so the sum changes on either.
 */
public record ParticipantValuesRow(Long checkIn, Integer application, Long fee) {}
