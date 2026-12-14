package app.scene.ai.credit;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.time.LocalDate;
import java.util.Map;
import org.junit.jupiter.api.Test;

class AiCreditPropertiesTest {

  @Test
  void defaultsAreThreeThousandAndOneToFive() {
    AiCreditProperties properties = new AiCreditProperties(null, null);
    assertThat(properties.monthlyLimit()).isEqualTo(3000);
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
  void theMonthIsTheKoreanOne() {
    assertThat(AiCredits.month(Instant.parse("2026-11-30T14:59:59Z")))
        .isEqualTo(LocalDate.parse("2026-11-01"));
    assertThat(AiCredits.month(Instant.parse("2026-11-30T15:00:00Z")))
        .isEqualTo(LocalDate.parse("2026-12-01"));
  }
}
