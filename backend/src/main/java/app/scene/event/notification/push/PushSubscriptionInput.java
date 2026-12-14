package app.scene.event.notification.push;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import java.net.URI;
import java.util.Locale;
import java.util.Map;
import tools.jackson.databind.JsonNode;

/**
 * The browser's {@code PushSubscription.toJSON()} as participants and operators send it: an {@code
 * https} endpoint on an allowed push service host, and its two keys. Anything else is {@code 400
 * VALIDATION_FAILED} with the field name.
 */
record PushSubscriptionInput(String endpoint, String p256dh, String auth) {

  static final int ENDPOINT_MAX = 1024;

  static PushSubscriptionInput parse(JsonNode body, PushProperties properties) {
    String endpoint = endpoint(body, properties);
    JsonNode keys = body.get("keys");
    return new PushSubscriptionInput(
        endpoint, key(keys, "p256dh", P256.POINT_LENGTH), key(keys, "auth", 16));
  }

  /** An {@code https} URL on one of the allowed push service hosts. */
  static String endpoint(JsonNode body, PushProperties properties) {
    JsonNode node = body == null ? null : body.get("endpoint");
    if (node == null || !node.isString()) {
      throw invalid("endpoint");
    }
    String text = node.asString();
    if (text.length() > ENDPOINT_MAX) {
      throw invalid("endpoint");
    }
    try {
      URI uri = new URI(text);
      String host = uri.getHost() == null ? "" : uri.getHost().toLowerCase(Locale.ROOT);
      boolean allowed =
          properties.allowedHosts().stream()
              .map(h -> h.toLowerCase(Locale.ROOT))
              .anyMatch(h -> host.equals(h) || host.endsWith("." + h));
      if (!"https".equals(uri.getScheme())
          || uri.getUserInfo() != null
          || (uri.getPort() != -1 && uri.getPort() != 443)
          || !allowed) {
        throw invalid("endpoint");
      }
    } catch (java.net.URISyntaxException e) {
      throw invalid("endpoint");
    }
    return text;
  }

  private static String key(JsonNode keys, String name, int length) {
    JsonNode node = keys == null ? null : keys.get(name);
    if (node == null || !node.isString()) {
      throw invalid(name);
    }
    try {
      byte[] raw = Base64Url.decode(node.asString());
      if (raw.length != length || (length == P256.POINT_LENGTH && raw[0] != 0x04)) {
        throw invalid(name);
      }
      return Base64Url.encode(raw);
    } catch (IllegalArgumentException e) {
      throw invalid(name);
    }
  }

  private static SceneException invalid(String field) {
    return new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", field));
  }
}
