package app.scene.event.notice.polish;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.event.notice.polish.mapper.AiDailyCallMapper;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * The daily limit (DEC-099 §4): one call is taken from the event's and the space's count for the
 * Korean calendar day before the model is asked, in its own short transaction (never around the
 * call). Either full: {@code 429 AI_DAILY_LIMIT} and neither count moves.
 */
@Component
public class AiDailyCalls {

  static final ZoneId ZONE = ZoneId.of("Asia/Seoul");

  private final AiDailyCallMapper mapper;
  private final AiProperties properties;
  private final Clock clock;

  public AiDailyCalls(AiDailyCallMapper mapper, AiProperties properties, Clock clock) {
    this.mapper = mapper;
    this.properties = properties;
    this.clock = clock;
  }

  @Transactional
  public void take(String feature, UUID spaceId, UUID eventId) {
    LocalDate day = LocalDate.now(clock.withZone(ZONE));
    if (mapper.take(feature, "EVENT", eventId, day, properties.eventDailyLimit()) == 0) {
      throw new SceneException(ErrorCode.AI_DAILY_LIMIT, Map.of("scope", "EVENT"));
    }
    if (mapper.take(feature, "SPACE", spaceId, day, properties.spaceDailyLimit()) == 0) {
      throw new SceneException(ErrorCode.AI_DAILY_LIMIT, Map.of("scope", "SPACE"));
    }
  }
}
