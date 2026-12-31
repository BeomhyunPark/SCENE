package app.scene.ai.credit;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDate;
import java.util.Map;
import org.junit.jupiter.api.Test;

class AiCreditPropertiesTest {

  @Test
  void defaultsAreNineteenHundredAndOneToFive() {
    AiCreditProperties properties = new AiCreditProperties(null, null);
    assertThat(properties.monthlyLimit()).isEqualTo(1900);
    assertThat(properties.rate("anything")).isEqualTo(AiCreditProperties.DEFAULT_RATE);
    assertThat(properties.credits("anything", 1000, 1000)).isEqualTo(6);
  }

  @Test
  void creditsRoundUpPerModelRate() {
    AiCreditProperties properties =
        new AiCreditProperties(100, Map.of("cheap", new AiCreditProperties.Rate(200, 1000)));
    assertThat(properties.credits("cheap", 0, 0)).isZero();
    assertThat(properties.credits("cheap", 1, 0)).isEqualTo(1);
    assertThat(properties.credits("cheap", 5000, 1000)).isEqualTo(2);
    assertThat(properties.credits("cheap", 5001, 1000)).isEqualTo(3);
    assertThat(properties.credits("other", 1000, 0)).isEqualTo(1);
  }

  @Test
  void cheaperModelsCostFewerCreditsUnlessConfigured() {
    AiCreditProperties properties = new AiCreditProperties(null, null);
    assertThat(properties.credits("claude-opus-5-5", 1_000_000, 0)).isEqualTo(1000);
    assertThat(properties.credits("claude-sonnet-5-5", 1_000_000, 1_000_000)).isEqualTo(3000);
    assertThat(properties.credits("claude-haiku-5-5", 1_000_000, 1_000_000)).isEqualTo(150);
    AiCreditProperties own =
        new AiCreditProperties(
            null, Map.of("claude-haiku-5-5", new AiCreditProperties.Rate(1000, 5000)));
    assertThat(own.credits("claude-haiku-5-5", 1_000_000, 0)).isEqualTo(1000);
  }

  @Test
  void aPeriodStartsOnTheBillingDay() {
    LocalDate dec16 = LocalDate.parse("2026-12-16");
    LocalDate dec17 = LocalDate.parse("2026-12-17");
    assertThat(AiCredits.periodStart(dec16, 17)).isEqualTo(LocalDate.parse("2026-11-17"));
    assertThat(AiCredits.periodStart(dec17, 17)).isEqualTo(dec17);
    assertThat(AiCredits.next(dec17, 17)).isEqualTo(LocalDate.parse("2027-01-17"));
    // The 1st is the calendar month.
    assertThat(AiCredits.periodStart(dec16, 1)).isEqualTo(LocalDate.parse("2026-12-01"));
    assertThat(AiCredits.next(LocalDate.parse("2026-12-01"), 1))
        .isEqualTo(LocalDate.parse("2027-01-01"));
  }

  @Test
  void aMonthWithoutTheBillingDayStartsOnItsLastDay() {
    // Billing on the 31st: February starts on the 28th, March on the 31st again.
    assertThat(AiCredits.periodStart(LocalDate.parse("2027-02-27"), 31))
        .isEqualTo(LocalDate.parse("2027-01-31"));
    assertThat(AiCredits.next(LocalDate.parse("2027-01-31"), 31))
        .isEqualTo(LocalDate.parse("2027-02-28"));
    assertThat(AiCredits.periodStart(LocalDate.parse("2027-03-01"), 31))
        .isEqualTo(LocalDate.parse("2027-02-28"));
    assertThat(AiCredits.next(LocalDate.parse("2027-02-28"), 31))
        .isEqualTo(LocalDate.parse("2027-03-31"));
    assertThat(AiCredits.periodStart(LocalDate.parse("2028-02-29"), 30))
        .isEqualTo(LocalDate.parse("2028-02-29"));
  }
}
