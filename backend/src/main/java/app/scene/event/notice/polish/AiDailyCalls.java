package app.scene.event.notice.polish;

import app.scene.ai.credit.AiCredits;
import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.event.notice.polish.mapper.AiDailyCallMapper;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Map;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * The gate every AI feature passes (DEC-099 §4, #857). Before the model is asked, {@link #take}
 * checks the space's monthly credits ({@code 429 AI_CREDITS_EXHAUSTED}, no count moves) and then
 * takes one call from the event's and the space's count for the Korean calendar day, in its own
 * short transaction (never around the call). Either full: {@code 429 AI_DAILY_LIMIT} and neither
 * count moves. After an answer, {@link #used} charges its tokens to the space's credits.
 */
@Component
public class AiDailyCalls {

  private static final Logger log = LoggerFactory.getLogger(AiDailyCalls.class);

  static final ZoneId ZONE = ZoneId.of("Asia/Seoul");

  private final AiDailyCallMapper mapper;
  private final AiProperties properties;
  private final Clock clock;
  private final AiCredits credits;

  /** Whether {@code feature} already answered once on the event (#1185). */
  public boolean usedBefore(String feature, UUID spaceId, UUID eventId) {
    return credits.usedBefore(spaceId, eventId, feature);
  }

  public AiDailyCalls(
      AiDailyCallMapper mapper, AiProperties properties, Clock clock, AiCredits credits) {
    this.mapper = mapper;
    this.properties = properties;
    this.clock = clock;
    this.credits = credits;
  }

  @Transactional
  public void take(String feature, UUID spaceId, UUID eventId) {
    take(feature, spaceId, eventId, false);
  }

  /**
   * {@code free}: the call is on us (#1185), so the space's credits are not checked. The daily
   * counts still apply.
   */
  @Transactional
  public void take(String feature, UUID spaceId, UUID eventId, boolean free) {
    if (!free) {
      credits.ensureLeft(spaceId);
    }
    count(feature, spaceId, eventId, 1);
  }

  /**
   * {@code times} as many calls a day as other features have, for a conversation of short asks
   * (DEC-193). The space's credits still bound it.
   */
  @Transactional
  public void takeOften(String feature, UUID spaceId, UUID eventId, int times) {
    credits.ensureLeft(spaceId);
    count(feature, spaceId, eventId, times);
  }

  private void count(String feature, UUID spaceId, UUID eventId, int times) {
    LocalDate day = LocalDate.now(clock.withZone(ZONE));
    if (mapper.take(feature, "EVENT", eventId, day, properties.eventDailyLimit() * times) == 0) {
      throw new SceneException(ErrorCode.AI_DAILY_LIMIT, Map.of("scope", "EVENT"));
    }
    countSpace(feature, spaceId, day, times);
  }

  /** As above for a call before there is an event (DEC-191): only the space's count. */
  @Transactional
  public void take(String feature, UUID spaceId) {
    credits.ensureLeft(spaceId);
    countSpace(feature, spaceId, LocalDate.now(clock.withZone(ZONE)), 1);
  }

  private void countSpace(String feature, UUID spaceId, LocalDate day, int times) {
    if (mapper.take(feature, "SPACE", spaceId, day, properties.spaceDailyLimit() * times) == 0) {
      throw new SceneException(ErrorCode.AI_DAILY_LIMIT, Map.of("scope", "SPACE"));
    }
  }

  /**
   * Charges an answered call to the space's monthly credits, at the configured model. Called right
   * after the model answers, also when the answer is then not used: the tokens were spent. A
   * failure to write the charge is logged and does not take the answer from the operator. {@code
   * eventId} is null for a call before there is an event.
   */
  public void used(
      String feature,
      UUID spaceId,
      UUID eventId,
      UUID actorId,
      long inputTokens,
      long outputTokens) {
    used(feature, spaceId, eventId, actorId, inputTokens, outputTokens, false);
  }

  /** As {@link #used}, for a call another model answered than Claude's (DEC-190). */
  public void used(
      String feature,
      String model,
      UUID spaceId,
      UUID eventId,
      UUID actorId,
      long inputTokens,
      long outputTokens) {
    charge(feature, model, spaceId, eventId, actorId, inputTokens, outputTokens, false);
  }

  /** As {@link #used}; {@code free} keeps the call's tokens with 0 credits (#1185). */
  public void used(
      String feature,
      UUID spaceId,
      UUID eventId,
      UUID actorId,
      long inputTokens,
      long outputTokens,
      boolean free) {
    charge(
        feature,
        properties.model(feature),
        spaceId,
        eventId,
        actorId,
        inputTokens,
        outputTokens,
        free);
  }

  private void charge(
      String feature,
      String model,
      UUID spaceId,
      UUID eventId,
      UUID actorId,
      long inputTokens,
      long outputTokens,
      boolean free) {
    try {
      if (free) {
        credits.recordFree(spaceId, eventId, actorId, feature, model, inputTokens, outputTokens);
        return;
      }
      credits.charge(spaceId, eventId, actorId, feature, model, inputTokens, outputTokens);
    } catch (RuntimeException e) {
      log.error(
          "ai credit charge failed feature={} space={} event={} inputTokens={} outputTokens={}",
          feature,
          spaceId,
          eventId,
          inputTokens,
          outputTokens,
          e);
    }
  }
}
