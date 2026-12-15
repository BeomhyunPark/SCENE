package app.scene.event.fee;

import java.time.Instant;
import java.util.UUID;

/**
 * A participant with a SUBMITTED application (the latest one) and their {@code event_fee_payments}
 * row, if any. {@code version} is null while there is no row: 확인 전 at the event amount. {@code
 * confirmedByName} is the display name of who confirmed, while paid.
 */
public record FeePersonRow(
    UUID participantId,
    UUID applicationId,
    String name,
    String cohort,
    boolean paid,
    Integer customAmount,
    Instant paidAt,
    UUID confirmedBy,
    String confirmedByName,
    String memo,
    Integer version) {}
