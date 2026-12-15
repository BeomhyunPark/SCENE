package app.scene.event.fee;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** Operator bodies of api.md "회비". Amounts are whole won. */
public final class FeeViews {

  private FeeViews() {}

  /** {@code version} 0 means nothing was saved yet. */
  public record Settings(Integer amount, String guide, LocalDate dueDate, int version) {

    static final Settings EMPTY = new Settings(null, null, null, 0);

    static Settings of(FeeSettingsRow row) {
      return row == null
          ? EMPTY
          : new Settings(row.amount(), row.guide(), row.dueDate(), row.version());
    }
  }

  /**
   * One person. {@code amount} is what they owe: {@code customAmount} when set, else the event
   * amount, else null. {@code version} 0 means no row yet.
   */
  public record Person(
      UUID participantId,
      UUID applicationId,
      String name,
      String cohort,
      Integer amount,
      Integer customAmount,
      boolean paid,
      Instant paidAt,
      String confirmedByName,
      String memo,
      int version) {

    static Person of(FeePersonRow row, Integer eventAmount) {
      return new Person(
          row.participantId(),
          row.applicationId(),
          row.name(),
          row.cohort(),
          row.customAmount() != null ? row.customAmount() : eventAmount,
          row.customAmount(),
          row.paid(),
          row.paidAt(),
          row.confirmedByName(),
          row.memo(),
          row.version() == null ? 0 : row.version());
    }
  }

  /** {@code GET …/fees}: the settings and every person with a SUBMITTED application, by name. */
  public record Board(Settings settings, List<Person> people) {}
}
