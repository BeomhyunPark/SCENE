package app.scene.ai.credit;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Map;
import java.util.UUID;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * The monthly AI credit pool of a space (#857). Every AI feature passes {@link #ensureLeft} before
 * the model is asked, and {@link #charge}s the tokens of the answer after. A period runs from the
 * space's billing day (Asia/Seoul) to the same day next month, so the pool is full again on that
 * day with nothing to reset. A month without the day (the 31st in April) starts on its last day.
 * There is no payment yet, so the billing day is the day the space was created (V71).
 *
 * <p>The check and the charge are separate because the cost is known only after the answer: calls
 * already on their way when the pool runs out still finish and are charged, so the used number may
 * end a little over the limit. The next call is then refused.
 */
@Component
@EnableConfigurationProperties(AiCreditProperties.class)
public class AiCredits {

  public static final ZoneId ZONE = ZoneId.of("Asia/Seoul");

  /** What the operator sees. {@code resetsOn} is the next billing day, a Korean date. */
  public record Balance(long limit, long used, long remaining, LocalDate resetsOn) {}

  private final AiCreditMapper mapper;
  private final AiCreditProperties properties;
  private final Clock clock;

  public AiCredits(AiCreditMapper mapper, AiCreditProperties properties, Clock clock) {
    this.mapper = mapper;
    this.properties = properties;
    this.clock = clock;
  }

  @Transactional(readOnly = true)
  public Balance balance(UUID spaceId) {
    LocalDate month = period(spaceId, clock.instant());
    Integer own = mapper.findLimit(spaceId);
    long limit = own == null ? properties.monthlyLimit() : own;
    long used = mapper.findUsed(spaceId, month);
    return new Balance(limit, used, Math.max(0, limit - used), next(month, billingDay(spaceId)));
  }

  /** {@code 429 AI_CREDITS_EXHAUSTED} when nothing is left this month. */
  public void ensureLeft(UUID spaceId) {
    Balance balance = balance(spaceId);
    if (balance.remaining() <= 0) {
      throw new SceneException(
          ErrorCode.AI_CREDITS_EXHAUSTED,
          Map.<String, Object>of(
              "limit", balance.limit(), "resetsOn", balance.resetsOn().toString()));
    }
  }

  /** Whether {@code feature} already answered once on the event, free or charged. */
  @Transactional(readOnly = true)
  public boolean usedBefore(UUID spaceId, UUID eventId, String feature) {
    return mapper.hasUsage(spaceId, eventId, feature);
  }

  /**
   * Records one answered call of {@code actorId} and adds its credits to this month. Returns the
   * credits.
   */
  @Transactional
  public long charge(
      UUID spaceId,
      UUID eventId,
      UUID actorId,
      String feature,
      String model,
      long inputTokens,
      long outputTokens) {
    return record(spaceId, eventId, actorId, feature, model, inputTokens, outputTokens, false);
  }

  /**
   * Records one answered call that the space does not pay for (#1185): its tokens are kept with 0
   * credits, so the next call on the event is charged.
   */
  @Transactional
  public void recordFree(
      UUID spaceId,
      UUID eventId,
      UUID actorId,
      String feature,
      String model,
      long inputTokens,
      long outputTokens) {
    record(spaceId, eventId, actorId, feature, model, inputTokens, outputTokens, true);
  }

  private long record(
      UUID spaceId,
      UUID eventId,
      UUID actorId,
      String feature,
      String model,
      long inputTokens,
      long outputTokens,
      boolean free) {
    Instant now = clock.instant();
    LocalDate month = period(spaceId, now);
    long credits = free ? 0 : properties.credits(model, inputTokens, outputTokens);
    mapper.insertUsage(
        spaceId,
        eventId,
        actorId,
        feature,
        model,
        Math.max(0, inputTokens),
        Math.max(0, outputTokens),
        credits,
        month,
        now);
    if (credits > 0) {
      mapper.addUsed(spaceId, month, credits);
    }
    return credits;
  }

  private LocalDate period(UUID spaceId, Instant now) {
    return periodStart(LocalDate.ofInstant(now, ZONE), billingDay(spaceId));
  }

  private int billingDay(UUID spaceId) {
    Integer day = mapper.findBillingDay(spaceId);
    return day == null ? 1 : day;
  }

  /** The first day of the period {@code today} is in, for a period starting on {@code day}. */
  static LocalDate periodStart(LocalDate today, int day) {
    LocalDate thisMonth = on(today, day);
    return today.isBefore(thisMonth) ? on(today.minusMonths(1), day) : thisMonth;
  }

  /** The first day of the period after the one starting on {@code start}. */
  static LocalDate next(LocalDate start, int day) {
    return on(start.plusMonths(1), day);
  }

  private static LocalDate on(LocalDate inMonth, int day) {
    return inMonth.withDayOfMonth(Math.min(day, inMonth.lengthOfMonth()));
  }
}
