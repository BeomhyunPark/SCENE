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

  public AiDailyCalls(
      AiDailyCallMapper mapper, AiProperties properties, Clock clock, AiCredits credits) {
    this.mapper = mapper;
    this.properties = properties;
    this.clock = clock;
    this.credits = credits;
  }

  @Transactional
  public void take(String feature, UUID spaceId, UUID eventId) {
    credits.ensureLeft(spaceId);
    LocalDate day = LocalDate.now(clock.withZone(ZONE));
    if (mapper.take(feature, "EVENT", eventId, day, properties.eventDailyLimit()) == 0) {
      throw new SceneException(ErrorCode.AI_DAILY_LIMIT, Map.of("scope", "EVENT"));
    }
    if (mapper.take(feature, "SPACE", spaceId, day, properties.spaceDailyLimit()) == 0) {
      throw new SceneException(ErrorCode.AI_DAILY_LIMIT, Map.of("scope", "SPACE"));
    }
  }

  /**
   * Charges an answered call to the space's monthly credits, at the configured model. Called right
   * after the model answers, also when the answer is then not used: the tokens were spent. A
   * failure to write the charge is logged and does not take the answer from the operator.
   */
  public void used(
      String feature, UUID spaceId, UUID eventId, long inputTokens, long outputTokens) {
    try {
      credits.charge(
          spaceId, eventId, feature, properties.model(feature), inputTokens, outputTokens);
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
