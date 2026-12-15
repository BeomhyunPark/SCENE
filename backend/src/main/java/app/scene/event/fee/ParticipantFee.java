package app.scene.event.fee;

import java.time.Instant;
import java.time.LocalDate;

/**
 * {@code GET /participant/fee} (DEC-132). {@code status}: {@code OFF} (the feature is off or no
 * amount is set), {@code NOT_ELIGIBLE} (no SUBMITTED application), {@code UNPAID} or {@code PAID}.
 * Values are null for the first two. {@code amount} is the participant's own amount when an
 * operator set one. No memo and no one else.
 */
public record ParticipantFee(
    String status, Integer amount, String guide, LocalDate dueDate, Instant paidAt) {

  public static final String OFF = "OFF";
  public static final String NOT_ELIGIBLE = "NOT_ELIGIBLE";
  public static final String UNPAID = "UNPAID";
  public static final String PAID = "PAID";

  static ParticipantFee of(String status) {
    return new ParticipantFee(status, null, null, null, null);
  }
}
