package app.scene.ai.credit;

import java.util.Map;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * AI credits (#857). {@code monthlyLimit} is the credits one space (church) gets per Korean
 * calendar month unless {@code ai_credit_limits} names another number for it ({@code
 * SCENE_AI_CREDITS_MONTHLYLIMIT}). A call costs its tokens weighted by the model's {@link Rate}:
 * credits per million input and output tokens. A model not in {@code rates} uses {@link
 * #DEFAULT_RATE}, so 1,000 input tokens are one credit and 1,000 output tokens five.
 */
@ConfigurationProperties("scene.ai.credits")
public record AiCreditProperties(Integer monthlyLimit, Map<String, Rate> rates) {

  public static final int DEFAULT_MONTHLY_LIMIT = 3000;
  public static final Rate DEFAULT_RATE = new Rate(1000, 5000);

  /** Credits per million tokens. */
  public record Rate(long input, long output) {

    public Rate {
      if (input < 0 || output < 0) {
        throw new IllegalArgumentException("scene.ai.credits.rates must not be negative");
      }
    }
  }

  public AiCreditProperties {
    monthlyLimit = monthlyLimit == null || monthlyLimit < 0 ? DEFAULT_MONTHLY_LIMIT : monthlyLimit;
    rates = rates == null ? Map.of() : Map.copyOf(rates);
  }

  public Rate rate(String model) {
    return rates.getOrDefault(model, DEFAULT_RATE);
  }

  /** Whole credits for one call, rounded up: a call that used any token costs at least one. */
  public long credits(String model, long inputTokens, long outputTokens) {
    Rate rate = rate(model);
    long weighted =
        Math.multiplyExact(Math.max(0, inputTokens), rate.input())
            + Math.multiplyExact(Math.max(0, outputTokens), rate.output());
    return (weighted + 999_999) / 1_000_000;
  }
}
