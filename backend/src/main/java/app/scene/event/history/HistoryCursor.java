package app.scene.event.history;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.Base64;
import java.util.Map;
import java.util.UUID;

/**
 * Keyset position of the history list: the last row's time and id. The text form is opaque to the
 * client (base64url of {@code <ISO instant>_<uuid>}).
 */
public record HistoryCursor(Instant at, UUID id) {

  public String encode() {
    String raw = at.toString() + "_" + id;
    return Base64.getUrlEncoder()
        .withoutPadding()
        .encodeToString(raw.getBytes(StandardCharsets.UTF_8));
  }

  public static HistoryCursor decode(String text) {
    try {
      String raw = new String(Base64.getUrlDecoder().decode(text.strip()), StandardCharsets.UTF_8);
      int split = raw.lastIndexOf('_');
      if (split < 1) {
        throw invalid();
      }
      return new HistoryCursor(
          Instant.parse(raw.substring(0, split)), UUID.fromString(raw.substring(split + 1)));
    } catch (IllegalArgumentException | DateTimeParseException e) {
      throw invalid();
    }
  }

  private static SceneException invalid() {
    return new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "cursor"));
  }
}
