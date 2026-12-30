package app.scene.event.design.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import app.scene.ai.ImageAiProperties;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** The two OpenAI Images requests and the answer, against a server on this machine. */
class OpenAiDesignPainterTest {

  private static final byte[] JPEG = {(byte) 0xff, (byte) 0xd8, (byte) 0xff, 1, 2, 3};
  private static final JsonMapper JSON = JsonMapper.builder().build();

  private record Seen(String path, String key, String type, byte[] body) {
    String text() {
      return new String(body, StandardCharsets.ISO_8859_1);
    }
  }

  private final AtomicReference<Seen> seen = new AtomicReference<>();
  private HttpServer server;
  private int status = 200;
  private String answer =
      "{\"data\":[{\"b64_json\":\""
          + Base64.getEncoder().encodeToString(JPEG)
          + "\"}],\"usage\":{\"input_tokens\":120,\"output_tokens\":1600}}";
  private OpenAiDesignPainter painter;

  @BeforeEach
  void start() throws IOException {
    server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
    server.createContext(
        "/",
        exchange -> {
          seen.set(
              new Seen(
                  exchange.getRequestURI().getPath(),
                  exchange.getRequestHeaders().getFirst("Authorization"),
                  exchange.getRequestHeaders().getFirst("Content-Type"),
                  exchange.getRequestBody().readAllBytes()));
          byte[] body = answer.getBytes(StandardCharsets.UTF_8);
          exchange.sendResponseHeaders(status, body.length);
          exchange.getResponseBody().write(body);
          exchange.close();
        });
    server.start();
    painter =
        new OpenAiDesignPainter(
            new ImageAiProperties(
                "key-not-real",
                null,
                null,
                "http://"
                    + server.getAddress().getHostString()
                    + ":"
                    + server.getAddress().getPort()),
            JSON);
  }

  @AfterEach
  void stop() {
    server.stop(0);
  }

  @Test
  void aNewPictureIsGeneratedFromTheSceneAlone() throws Exception {
    DesignPainter.Painting painting =
        painter.paint(new DesignPainter.Request("A lake", DesignPainter.Shape.PORTRAIT, null));
    assertThat(painting.jpeg()).isEqualTo(JPEG);
    assertThat(painting.inputTokens()).isEqualTo(120);
    assertThat(painting.outputTokens()).isEqualTo(1600);
    assertThat(seen.get().path()).isEqualTo("/v1/images/generations");
    assertThat(seen.get().key()).isEqualTo("Bearer key-not-real");
    JsonNode body = JSON.readTree(seen.get().body());
    assertThat(body.get("model").asString()).isEqualTo("gpt-image-2.5-sunburst");
    assertThat(body.get("prompt").asString()).isEqualTo("A lake");
    assertThat(body.get("size").asString()).isEqualTo("1088x1536");
    assertThat(body.get("quality").asString()).isEqualTo("medium");
    assertThat(body.get("output_format").asString()).isEqualTo("jpeg");
    assertThat(body.get("output_compression").isInt()).isTrue();
  }

  @Test
  void aPictureAfterAnotherIsAnEditOfIt() throws Exception {
    painter.paint(new DesignPainter.Request("Wider", DesignPainter.Shape.LANDSCAPE, JPEG));
    assertThat(seen.get().path()).isEqualTo("/v1/images/edits");
    assertThat(seen.get().type()).startsWith("multipart/form-data; boundary=scene-");
    String boundary = seen.get().type().substring(seen.get().type().indexOf('=') + 1);
    assertThat(seen.get().text())
        .contains("name=\"size\"\r\n\r\n1824x1024\r\n")
        .contains("name=\"prompt\"\r\n\r\nWider\r\n")
        .contains(
            "name=\"image[]\"; filename=\"scene.jpg\"\r\nContent-Type: image/jpeg\r\n\r\n"
                + new String(JPEG, StandardCharsets.ISO_8859_1))
        .endsWith("\r\n--" + boundary + "--\r\n");
  }

  @Test
  void aRefusalKeepsTheCodeAndNeverTheWords() {
    status = 400;
    answer = "{\"error\":{\"code\":\"moderation_blocked\",\"message\":\"A lake was refused\"}}";
    assertThatThrownBy(
            () ->
                painter.paint(
                    new DesignPainter.Request("A lake", DesignPainter.Shape.PORTRAIT, null)))
        .isInstanceOf(DesignPainter.Failure.class)
        .hasMessage("http 400 moderation_blocked");
    status = 200;
    answer = "{\"data\":[{\"b64_json\":\"AAAA\"}]}";
    assertThatThrownBy(
            () ->
                painter.paint(
                    new DesignPainter.Request("A lake", DesignPainter.Shape.PORTRAIT, null)))
        .hasMessage("not a jpeg");
    status = 502;
    answer = "<html>";
    assertThatThrownBy(
            () ->
                painter.paint(
                    new DesignPainter.Request("A lake", DesignPainter.Shape.PORTRAIT, null)))
        .hasMessage("http 502");
  }
}
