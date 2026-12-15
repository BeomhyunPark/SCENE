package app.scene.event.home;

/**
 * The participant's (or Kakao family's, DEC-130 §5) newest {@code checkin_logs.seq} and newest
 * application revision, or null. {@code fee} (DEC-132) is the fee settings version plus the fee row
 * versions of the same people, or null while the event has no fee settings; all only grow, so the
 * sum changes on any of them.
 */
public record ParticipantValuesRow(Long checkIn, Long application, Long fee) {}
