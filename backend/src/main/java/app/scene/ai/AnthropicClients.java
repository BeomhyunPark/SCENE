package app.scene.ai;

import app.scene.event.notice.polish.AiProperties;
import com.anthropic.client.AnthropicClient;
import com.anthropic.client.okhttp.AnthropicOkHttpClient;
import org.springframework.beans.factory.DisposableBean;
import org.springframework.stereotype.Component;

/**
 * The one Claude client a feature asks for (DEC-100). It is built on first use from {@code
 * scene.ai} (key, timeout, no retry: #1182) and closed at shutdown, so a feature that never runs,
 * or a server without a key, never builds one. New AI features share it instead of each building
 * their own.
 */
@Component
public class AnthropicClients implements DisposableBean {

  private final AiProperties properties;
  private volatile AnthropicClient client;

  public AnthropicClients(AiProperties properties) {
    this.properties = properties;
  }

  public AnthropicClient get() {
    AnthropicClient current = client;
    if (current == null) {
      synchronized (this) {
        current = client;
        if (current == null) {
          current =
              AnthropicOkHttpClient.builder()
                  .apiKey(properties.anthropicApiKey())
                  .timeout(properties.timeout())
                  .maxRetries(0)
                  .build();
          client = current;
        }
      }
    }
    return current;
  }

  @Override
  public void destroy() {
    AnthropicClient current = client;
    if (current != null) {
      current.close();
    }
  }
}
