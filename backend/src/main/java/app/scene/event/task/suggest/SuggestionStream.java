package app.scene.event.task.suggest;

import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import tools.jackson.databind.json.JsonMapper;

/**
 * Writes suggestions to the screen as server-sent events while the model works (#1363): {@code
 * task} for each, then {@code done} or {@code failed}. The response starts with the first event, so
 * a refusal before it is still an ordinary problem response. A screen that has gone away is not an
 * error: the rest is dropped and the model's answer is still counted.
 */
final class SuggestionStream {

  private final HttpServletResponse response;
  private final JsonMapper json;
  private boolean started;
  private boolean gone;

  SuggestionStream(HttpServletResponse response, JsonMapper json) {
    this.response = response;
    this.json = json;
  }

  boolean started() {
    return started;
  }

  void task(TaskSuggest.Suggestion suggestion) {
    send("task", suggestion);
  }

  void done() {
    send("done", Map.of());
  }

  void failed(String code) {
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
