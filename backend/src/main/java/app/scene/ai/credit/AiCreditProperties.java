package app.scene.ai.credit;

import java.math.BigDecimal;
import java.util.Map;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * AI credits (#857). {@code monthlyLimit} is the credits one space (church) gets per billing period
 * (from its billing day, see {@link AiCredits}) unless {@code ai_credit_limits} names another
 * number for it ({@code SCENE_AI_CREDITS_MONTHLYLIMIT}). A call costs its tokens weighted by the
 * model's {@link Rate}: credits per million input and output tokens. A model not in {@code rates}
 * uses {@link #KNOWN_RATES} and then {@link #DEFAULT_RATE}, so on Opus 5.5 1,000 input tokens are
 * one credit and 1,000 output tokens five: one credit is about 0.004 USD at its 4 / 20 USD per
 * million tokens. The known rates keep that credit price for the cheaper models a feature may be
 * set to (#1182).
 */
@ConfigurationProperties("scene.ai.credits")
public record AiCreditProperties(Integer monthlyLimit, Map<String, Rate> rates) {

  /** What one credit is worth, see {@link #KNOWN_RATES}. */
  private static final BigDecimal USD_PER_CREDIT = new BigDecimal("0.004");

  public static final int DEFAULT_MONTHLY_LIMIT = 1900;
  public static final Rate DEFAULT_RATE = new Rate(1000, 5000);

  /**
   * Per model id, at one credit ≈ 0.004 USD (Sonnet 2 / 10, Haiku 5.5 0.10 / 0.50 USD; GPT Image
   * 2.5 8 / 30 USD for pictures in and out, DEC-190).
   */
  public static final Map<String, Rate> KNOWN_RATES =
      Map.of(
          "claude-opus-5-6", DEFAULT_RATE,
          "claude-opus-5-5", DEFAULT_RATE,
          "claude-sonnet-5-6", new Rate(500, 2500),
          "claude-sonnet-5-5", new Rate(500, 2500),
          "claude-haiku-5-5", new Rate(25, 125),
          "gpt-image-2.5-sunburst", new Rate(2000, 7500));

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
    Rate own = rates.get(model);
    return own != null ? own : KNOWN_RATES.getOrDefault(model, DEFAULT_RATE);
  }

  /** About what the tokens cost in USD, free calls (#1185) included. Not rounded up per call. */
  public BigDecimal usd(String model, long inputTokens, long outputTokens) {
    return BigDecimal.valueOf(weighted(model, inputTokens, outputTokens))
        .movePointLeft(6)
        .multiply(USD_PER_CREDIT);
  }

  /** Whole credits for one call, rounded up: a call that used any token costs at least one. */
  public long credits(String model, long inputTokens, long outputTokens) {
    return (weighted(model, inputTokens, outputTokens) + 999_999) / 1_000_000;
  }

  /** Credits times a million. */
  private long weighted(String model, long inputTokens, long outputTokens) {
    Rate rate = rate(model);
    return Math.multiplyExact(Math.max(0, inputTokens), rate.input())
        + Math.multiplyExact(Math.max(0, outputTokens), rate.output());
  }
}
