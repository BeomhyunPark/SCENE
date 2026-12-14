package app.scene.event.notice.polish;

import java.time.Duration;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * AI notice polish (DEC-099). {@code anthropicApiKey} is the Claude Console API key from the home
 * server's {@code .env} ({@code ANTHROPIC_API_KEY}); blank (the default) turns the feature off and
 * the server starts as before. {@code model} is the Claude model ID ({@code SCENE_AI_MODEL}) every
 * feature uses unless {@code models} names another one for it (#1182): the key is the feature's
 * usage name ({@code NOTICE_POLISH}, {@code SHEET_CHAT} …), compared without case, "_", "-" or ".",
 * so {@code SCENE_AI_MODELS_NOTICEPOLISH=claude-haiku-5-5} works from {@code .env}.
 *
 * <p>{@code timeout} bounds one call, with no retry (#1182): nginx waits {@code 95 s} on the AI
 * paths, under Cloudflare's 100 s, so a longer wait or a second try would answer nobody. A larger
 * value is cut to {@link #MAX_TIMEOUT}. The two limits are calls per Korean calendar day per event
 * and per space (church); every attempt counts, also a failed one.
 */
@ConfigurationProperties("scene.ai")
public record AiProperties(
    String anthropicApiKey,
    String model,
    Duration timeout,
    Integer eventDailyLimit,
    Integer spaceDailyLimit,
    Map<String, String> models) {

  public static final String DEFAULT_MODEL = "claude-opus-5-5";

  /** Under nginx's 95 s on the AI paths (frontend/nginx.conf), with room for the work around it. */
  public static final Duration MAX_TIMEOUT = Duration.ofSeconds(85);

  public AiProperties {
    anthropicApiKey = anthropicApiKey == null ? "" : anthropicApiKey.strip();
    model = model == null || model.isBlank() ? DEFAULT_MODEL : model.strip();
    timeout = timeout == null || timeout.compareTo(MAX_TIMEOUT) > 0 ? MAX_TIMEOUT : timeout;
    eventDailyLimit = eventDailyLimit == null || eventDailyLimit < 1 ? 30 : eventDailyLimit;
    spaceDailyLimit = spaceDailyLimit == null || spaceDailyLimit < 1 ? 100 : spaceDailyLimit;
    Map<String, String> own = new HashMap<>();
    if (models != null) {
      models.forEach(
          (feature, id) -> {
            if (feature != null && id != null && !id.isBlank()) {
              own.put(key(feature), id.strip());
            }
          });
    }
    models = Map.copyOf(own);
  }

  /** The model ID for one feature: its own when {@code models} names one, else {@link #model}. */
  public String model(String feature) {
    return feature == null ? model : models.getOrDefault(key(feature), model);
  }

  /** Whether a key is set. A wrong key shows up as a failed call, not here. */
  public boolean enabled() {
    return !anthropicApiKey.isEmpty();
  }

  private static String key(String feature) {
    return feature.toLowerCase(Locale.ROOT).replaceAll("[_.\\-\\s]", "");
  }
}
