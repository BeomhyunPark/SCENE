package app.scene.ai;

import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import tools.jackson.databind.json.JsonMapper;

/**
 * Writes what the model proposes to the screen as server-sent events while it works (#1363): one
 * event for each item, then {@code done} or {@code failed}. The response starts with the first
 * event, so a refusal before it is still an ordinary problem response. A screen that has gone away
 * is not an error: the rest is dropped and the model's answer is still counted.
 */
public final class AiEventStream {

  private final HttpServletResponse response;
  private final JsonMapper json;
  private boolean started;
  private boolean gone;

  public AiEventStream(HttpServletResponse response, JsonMapper json) {
    this.response = response;
    this.json = json;
  }

  public boolean started() {
    return started;
  }

  /** One item, under the event name the screen listens for. */
  public void item(String event, Object item) {
    send(event, item);
  }

  public void done() {
    send("done", Map.of());
  }

  public void failed(String code) {
    send("failed", Map.of("code", code));
  }

  private void send(String event, Object data) {
    if (!started) {
      started = true;
      response.setContentType(MediaType.TEXT_EVENT_STREAM_VALUE);
      response.setCharacterEncoding(StandardCharsets.UTF_8);
      response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store, no-transform");
      // nginx would otherwise collect the small events and pass them on together.
      response.setHeader("X-Accel-Buffering", "no");
    }
    if (gone) {
      return;
    }
    try {
      String text = "event: " + event + "\ndata: " + json.writeValueAsString(data) + "\n\n";
      response.getOutputStream().write(text.getBytes(StandardCharsets.UTF_8));
      response.flushBuffer();
    } catch (IOException e) {
      gone = true;
    }
  }
}
