package app.scene.event.notice.polish;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * AI notice polish (DEC-099). {@code anthropicApiKey} is the Claude Console API key from the home
 * server's {@code .env} ({@code ANTHROPIC_API_KEY}); blank (the default) turns the feature off and
 * the server starts as before. {@code model} is the Claude model ID ({@code SCENE_AI_MODEL}).
 * {@code timeout} bounds one call (the SDK retries once inside it). The two limits are calls per
 * Korean calendar day per event and per space (church); every attempt counts, also a failed one.
 */
@ConfigurationProperties("scene.ai")
public record AiProperties(
    String anthropicApiKey,
    String model,
    Duration timeout,
    Integer eventDailyLimit,
    Integer spaceDailyLimit) {

  public static final String DEFAULT_MODEL = "claude-opus-5-5";

  public AiProperties {
    anthropicApiKey = anthropicApiKey == null ? "" : anthropicApiKey.strip();
    model = model == null || model.isBlank() ? DEFAULT_MODEL : model.strip();
    timeout = timeout == null ? Duration.ofSeconds(30) : timeout;
    eventDailyLimit = eventDailyLimit == null || eventDailyLimit < 1 ? 30 : eventDailyLimit;
    spaceDailyLimit = spaceDailyLimit == null || spaceDailyLimit < 1 ? 100 : spaceDailyLimit;
  }

  /** Whether a key is set. A wrong key shows up as a failed call, not here. */
  public boolean enabled() {
    return !anthropicApiKey.isEmpty();
  }
}
