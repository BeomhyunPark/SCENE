package app.scene.ai;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * The picture model (DEC-190). {@code openaiApiKey} is the OpenAI API key from the server's {@code
 * .env} ({@code OPENAI_API_KEY}); blank (the default) hides the design menu and the server starts
 * as before. Putting it in and starting the backend again is enough, no build. {@code quality} is
 * {@code low}, {@code medium} or {@code high}: a higher one costs more and takes longer.
 */
@ConfigurationProperties("scene.ai.image")
public record ImageAiProperties(String openaiApiKey, String model, String quality, String baseUrl) {

  public static final String DEFAULT_MODEL = "gpt-image-2.5-sunburst";
  public static final String DEFAULT_QUALITY = "medium";
  public static final String DEFAULT_BASE_URL = "https://api.openai.com";

  public ImageAiProperties {
    openaiApiKey = openaiApiKey == null ? "" : openaiApiKey.strip();
    model = model == null || model.isBlank() ? DEFAULT_MODEL : model.strip();
    quality = quality == null || quality.isBlank() ? DEFAULT_QUALITY : quality.strip();
    baseUrl = baseUrl == null || baseUrl.isBlank() ? DEFAULT_BASE_URL : baseUrl.strip();
  }

  public boolean enabled() {
    return !openaiApiKey.isEmpty();
  }

  /** Never the key. */
  @Override
  public String toString() {
    return "ImageAiProperties[model=" + model + ", quality=" + quality + "]";
  }
}
