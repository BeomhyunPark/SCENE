package app.scene.event.task.suggest;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import app.scene.ai.AnthropicClients;
import app.scene.event.notice.polish.AiProperties;
import com.anthropic.client.AnthropicClient;
import com.anthropic.client.okhttp.AnthropicOkHttpClient;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

/**
 * The real SDK against a local server that streams like the Messages API (#1363): a task is handed
 * on while the answer is still open, and an answer that does not end well is a failure.
 */
class TaskSuggestStreamTest {

  private static final TaskSuggestModel.Request REQUEST =
      new TaskSuggestModel.Request(
          "바자회", "기타", "1일간", "날짜 미정", "", List.of(), "", "", "", "", "", List.of(), 0);

  private final JsonMapper json = JsonMapper.builder().build();
  private final CountDownLatch firstSeen = new CountDownLatch(1);
  private volatile boolean firstSeenWhileOpen;
  private volatile String stopReason = "end_turn";
  private HttpServer server;
  private AnthropicClient client;
  private AnthropicTaskSuggestModel model;

  @BeforeEach
  void start() throws IOException {
    server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
    server.createContext(
        "/v1/messages",
        exchange -> {
          exchange.getRequestBody().readAllBytes();
          exchange.getResponseHeaders().add("Content-Type", "text/event-stream");
          exchange.sendResponseHeaders(200, 0);
          try (OutputStream out = exchange.getResponseBody()) {
            send(
                out,
                "message_start",
                "{\"type\":\"message_start\",\"message\":{\"id\":\"m\",\"type\":\"message\","
                    + "\"role\":\"assistant\",\"model\":\"claude-opus-5-5\",\"content\":[],"
                    + "\"stop_reason\":null,\"stop_sequence\":null,"
                    + "\"usage\":{\"input_tokens\":900,\"output_tokens\":1}}}");
            send(
                out,
                "content_block_start",
                "{\"type\":\"content_block_start\",\"index\":0,"
                    + "\"content_block\":{\"type\":\"text\",\"text\":\"\",\"citations\":null}}");
            text(out, "{\"tasks\":[{\"title\":\"판매 물품 모으기\",\"checklist\":[\"품목 정하기\"],");
            text(out, "\"daysBefore\":14}");
            firstSeenWhileOpen = firstSeen.await(10, TimeUnit.SECONDS);
            text(out, ",{\"title\":\"정산\",\"checklist\":[],\"daysBefore\":-1}]}");
            send(out, "content_block_stop", "{\"type\":\"content_block_stop\",\"index\":0}");
            send(
                out,
                "message_delta",
                "{\"type\":\"message_delta\",\"delta\":{\"stop_reason\":\""
                    + stopReason
                    + "\",\"stop_sequence\":null},\"usage\":{\"output_tokens\":120}}");
            send(out, "message_stop", "{\"type\":\"message_stop\"}");
          } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
          }
        });
    server.start();
    client =
        AnthropicOkHttpClient.builder()
            .apiKey("test-key-not-real")
            .baseUrl("http://127.0.0.1:" + server.getAddress().getPort())
            .maxRetries(0)
            .build();
    AiProperties properties =
        new AiProperties("test-key-not-real", null, null, null, null, Map.of());
    model =
        new AnthropicTaskSuggestModel(
            properties,
            new AnthropicClients(properties) {
              @Override
              public AnthropicClient get() {
                return client;
              }
            });
  }

  @AfterEach
  void stop() {
    client.close();
    server.stop(0);
  }

  private void text(OutputStream out, String piece) throws IOException {
    send(
        out,
        "content_block_delta",
        "{\"type\":\"content_block_delta\",\"index\":0,\"delta\":{\"type\":\"text_delta\",\"text\":"
            + json.writeValueAsString(piece)
            + "}}");
  }

  private static void send(OutputStream out, String event, String data) throws IOException {
    out.write(("event: " + event + "\ndata: " + data + "\n\n").getBytes(StandardCharsets.UTF_8));
    out.flush();
  }

  @Test
  void aTaskIsHandedOnBeforeTheAnswerIsOver() throws Exception {
    List<String> titles = new ArrayList<>();
    TaskSuggestModel.Reply reply =
        model.suggest(
            REQUEST,
            task -> {
              titles.add(task.title());
              firstSeen.countDown();
            });

    assertThat(firstSeenWhileOpen).isTrue();
    assertThat(titles).containsExactly("판매 물품 모으기", "정산");
    assertThat(reply.tasks().getFirst())
        .isEqualTo(new TaskSuggestModel.Candidate("판매 물품 모으기", List.of("품목 정하기"), 14));
    assertThat(reply.inputTokens()).isEqualTo(900);
    assertThat(reply.outputTokens()).isEqualTo(120);
  }

  @Test
  void anAnswerCutOffAtTheLimitFailsAfterItsTasks() {
    stopReason = "max_tokens";
    List<String> titles = new ArrayList<>();
    assertThatThrownBy(
            () ->
                model.suggest(
                    REQUEST,
                    task -> {
                      titles.add(task.title());
                      firstSeen.countDown();
                    }))
        .isInstanceOf(TaskSuggestModel.Failure.class)
        .hasMessageContaining("max_tokens");
    assertThat(titles).hasSize(2);
  }
}
