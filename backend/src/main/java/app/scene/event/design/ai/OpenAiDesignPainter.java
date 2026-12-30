package app.scene.event.design.ai;

import app.scene.ai.ImageAiProperties;
import app.scene.event.notice.polish.AiProperties;
import app.scene.event.schedule.paste.SchedulePaste;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.stereotype.Component;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/**
 * {@link DesignPainter} over the OpenAI Images API: {@code /v1/images/generations} for a new
 * picture and {@code /v1/images/edits} when an earlier one leads the way. One request, no retry, so
 * the answer comes inside nginx's 95 s like every AI call ({@link AiProperties#MAX_TIMEOUT}). An
 * error keeps the status and OpenAI's error code only, never the words sent.
 */
@Component
@EnableConfigurationProperties(ImageAiProperties.class)
class OpenAiDesignPainter implements DesignPainter {

  static final int JPEG_BYTES_MAX = 6_000_000;
  private static final String COMPRESSION = "90";

  private final ImageAiProperties properties;
  private final JsonMapper json;
  private final HttpClient http =
      HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();

  OpenAiDesignPainter(ImageAiProperties properties, JsonMapper json) {
    this.properties = properties;
    this.json = json;
  }

  @Override
  public Painting paint(Request request) throws Failure {
    HttpResponse<byte[]> response;
    try {
      response =
          http.send(
              request.reference() == null ? generation(request) : edit(request),
              HttpResponse.BodyHandlers.ofByteArray());
    } catch (IOException e) {
      throw new Failure(e.getClass().getSimpleName(), e);
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      throw new Failure("interrupted", e);
    }
    return read(response.statusCode(), response.body());
  }

  private Map<String, String> fields(Request request) {
    Map<String, String> fields = new LinkedHashMap<>();
    fields.put("model", properties.model());
    fields.put("prompt", request.scene());
    fields.put("size", request.shape().size());
    fields.put("quality", properties.quality());
    fields.put("output_format", "jpeg");
    fields.put("output_compression", COMPRESSION);
    return fields;
  }

  HttpRequest generation(Request request) {
    ObjectNode body = json.createObjectNode();
    fields(request).forEach(body::put);
    body.put("output_compression", Integer.parseInt(COMPRESSION));
    return to("/v1/images/generations", "application/json")
        .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body)))
        .build();
  }

  HttpRequest edit(Request request) {
    String boundary = "scene-" + UUID.randomUUID();
    ByteArrayOutputStream body = new ByteArrayOutputStream();
    fields(request)
        .forEach(
            (name, value) ->
                body.writeBytes(
                    ("--"
                            + boundary
                            + "\r\nContent-Disposition: form-data; name=\""
                            + name
                            + "\"\r\n\r\n"
                            + value
                            + "\r\n")
                        .getBytes(StandardCharsets.UTF_8)));
    body.writeBytes(
        ("--"
                + boundary
                + "\r\nContent-Disposition: form-data; name=\"image[]\"; filename=\"scene.jpg\""
                + "\r\nContent-Type: image/jpeg\r\n\r\n")
            .getBytes(StandardCharsets.UTF_8));
    body.writeBytes(request.reference());
    body.writeBytes(("\r\n--" + boundary + "--\r\n").getBytes(StandardCharsets.UTF_8));
    return to("/v1/images/edits", "multipart/form-data; boundary=" + boundary)
        .POST(HttpRequest.BodyPublishers.ofByteArray(body.toByteArray()))
        .build();
  }

  private HttpRequest.Builder to(String path, String contentType) {
    return HttpRequest.newBuilder(URI.create(properties.baseUrl() + path))
        .timeout(AiProperties.MAX_TIMEOUT)
        .header("Authorization", "Bearer " + properties.openaiApiKey())
        .header("Content-Type", contentType);
  }

  Painting read(int status, byte[] body) throws Failure {
    JsonNode answer;
    try {
      answer = json.readTree(body);
    } catch (JacksonException e) {
      throw new Failure("http " + status);
    }
    if (status != 200) {
      JsonNode code = answer.path("error").path("code");
      throw new Failure("http " + status + (code.isString() ? " " + code.asString() : ""));
    }
    JsonNode picture = answer.path("data").path(0).path("b64_json");
    if (!picture.isString()) {
      throw new Failure("no picture");
    }
    byte[] jpeg;
    try {
      jpeg = Base64.getDecoder().decode(picture.asString());
    } catch (IllegalArgumentException e) {
      throw new Failure("not base64");
    }
    if (jpeg.length > JPEG_BYTES_MAX || !SchedulePaste.looksLike("image/jpeg", jpeg)) {
      throw new Failure("not a jpeg");
    }
    JsonNode usage = answer.path("usage");
    return new Painting(
        jpeg, usage.path("input_tokens").asLong(0), usage.path("output_tokens").asLong(0));
  }
}
