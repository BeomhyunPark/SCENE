package app.scene.event.expense;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/**
 * One {@code event_expenses} row (DEC-159). {@code payer} null: the event's own money paid. {@code
 * needsCheck}: the model was unsure or could not read it, until an operator saves the row. {@code
 * hasPhoto} is false once the photo is deleted after the event.
 */
public record ExpenseRow(
    UUID id,
    UUID clientId,
    LocalDate spentOn,
    String store,
    Integer amount,
    String category,
    String payer,
    boolean repaid,
    String memo,
    boolean needsCheck,
    boolean hasPhoto,
    int version,
    Instant createdAt) {

  ExpenseRow with(
      LocalDate spentOn,
      String store,
      Integer amount,
      String category,
      String payer,
      boolean repaid,
      String memo) {
    return new ExpenseRow(
        id,
        clientId,
        spentOn,
        store,
        amount,
        category,
        payer,
        repaid,
        memo,
        needsCheck,
        hasPhoto,
        version,
        createdAt);
  }
}
