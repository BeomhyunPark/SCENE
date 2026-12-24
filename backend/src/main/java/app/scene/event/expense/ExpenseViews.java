package app.scene.event.expense;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** What the 지출 screen reads (DEC-159, api.md "지출"). Amounts are whole won. */
public final class ExpenseViews {

  private ExpenseViews() {}

  public record Income(String label, int amount) {}

  /** {@code version} is 0 before the first save. */
  public record Settings(Integer budget, List<Income> incomes, int version) {}

  /** 회비 confirmed so far; the screen shows it only while 회비 is on. */
  public record Fee(int paidCount, long received) {}

  public record Item(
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

    static Item of(ExpenseRow row) {
      return new Item(
          row.id(),
          row.clientId(),
          row.spentOn(),
          row.store(),
          row.amount(),
          row.category(),
          row.payer(),
          row.repaid(),
          row.memo(),
          row.needsCheck(),
          row.hasPhoto(),
          row.version(),
          row.createdAt());
    }
  }

  /** {@code aiAvailable}: the server has a model key, so a photo is read after it is sent. */
  public record Board(
      Settings settings, List<Item> items, Fee fee, List<String> categories, boolean aiAvailable) {}
}
