package app.scene.event.expense;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDate;
import org.junit.jupiter.api.Test;

/** What the model wrote, read by the code (DEC-159). */
class ExpenseServiceTest {

  @Test
  void totalIsWholeWon() {
    assertThat(ExpenseService.readTotal("284,300")).isEqualTo(284300);
    assertThat(ExpenseService.readTotal("58000원")).isEqualTo(58000);
    assertThat(ExpenseService.readTotal("₩ 12,800")).isEqualTo(12800);
    assertThat(ExpenseService.readTotal("")).isNull();
    assertThat(ExpenseService.readTotal("0")).isNull();
    assertThat(ExpenseService.readTotal("12.5")).isNull();
    assertThat(ExpenseService.readTotal("99999999999")).isNull();
    assertThat(ExpenseService.readTotal(null)).isNull();
  }

  @Test
  void dateMustBeADay() {
    assertThat(ExpenseService.readDate("2027-02-26")).isEqualTo(LocalDate.of(2027, 2, 26));
    assertThat(ExpenseService.readDate("2027-02-30")).isNull();
    assertThat(ExpenseService.readDate("02-26")).isNull();
    assertThat(ExpenseService.readDate("")).isNull();
  }

  @Test
  void storeLosesContactsAndExtraSpace() {
    assertThat(ExpenseService.readStore("  이마트   원주점 ")).isEqualTo("이마트 원주점");
    assertThat(ExpenseService.readStore("GS25 010-1234-5678")).doesNotContain("010");
    assertThat(ExpenseService.readStore("   ")).isNull();
    assertThat(ExpenseService.readStore("가".repeat(80))).hasSize(ExpenseService.STORE_MAX);
  }

  @Test
  void photoNamesSortByDay() {
    ExpenseRow row =
        new ExpenseRow(
            null,
            null,
            LocalDate.of(2027, 2, 26),
            "이마트/원주점",
            284300,
            "간식",
            null,
            false,
            null,
            false,
            true,
            1,
            null);
    assertThat(ExpenseFiles.photoName(row)).isEqualTo("2027-02-26_284300원_이마트 원주점");
  }
}
