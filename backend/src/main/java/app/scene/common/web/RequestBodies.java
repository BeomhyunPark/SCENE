package app.scene.common.web;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import tools.jackson.databind.JsonNode;

/**
 * Reads and checks the pieces of a JSON request body. Every failure is a {@code VALIDATION_FAILED}
 * naming the offending field, so the services that share these readers answer alike.
 */
public final class RequestBodies {

  private RequestBodies() {}

  /** One entry of a {@code changes} array: the participant and the raw entry it came from. */
  public record Move(UUID participantId, UUID from, UUID to, JsonNode item) {}

  public static SceneException invalid(String fieldName) {
    return new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", fieldName));
  }

  /** The named member of an object body; null when the body is missing or not an object. */
  public static JsonNode field(JsonNode body, String name) {
    return body == null || !body.isObject() ? null : body.get(name);
  }

  /** A trimmed text of 1–{@code max} code points. */
  public static String requiredName(JsonNode node, int max) {
    if (node == null || !node.isString()) {
      throw invalid("name");
    }
    String name = node.asString().strip();
    int length = name.codePointCount(0, name.length());
    if (length < 1 || length > max) {
      throw invalid("name");
    }
    return name;
  }

  public static int requiredVersion(JsonNode node) {
    if (node == null || !node.isIntegralNumber() || !node.canConvertToInt() || node.asInt() < 0) {
      throw invalid("expectedVersion");
    }
    return node.asInt();
  }

  /** A version from a query string: 1–9 digits. */
  public static int requiredVersion(String value) {
    if (value == null || !value.matches("[0-9]{1,9}")) {
      throw invalid("expectedVersion");
    }
    return Integer.parseInt(value);
  }

  public static long requiredBoardVersion(JsonNode node) {
    if (node == null || !node.isIntegralNumber() || !node.canConvertToLong() || node.asLong() < 0) {
      throw invalid("expectedBoardVersion");
    }
    return node.asLong();
  }

  /** A boolean that may be missing or null, which reads as false. */
  public static boolean flag(JsonNode node, String fieldName) {
    return flag(node, fieldName, false);
  }

  /** A boolean that may be missing or null, which reads as {@code fallback}. */
  public static boolean flag(JsonNode node, String fieldName, boolean fallback) {
    if (node == null || node.isNull()) {
      return fallback;
    }
    if (!node.isBoolean()) {
      throw invalid(fieldName);
    }
    return node.asBoolean();
  }

  /** {@code PEOPLE} → false, {@code ALL} → true. */
  public static boolean resetScope(JsonNode node) {
    if (node != null && node.isString()) {
      switch (node.asString()) {
        case "PEOPLE" -> {
          return false;
        }
        case "ALL" -> {
          return true;
        }
        default -> {}
      }
    }
    throw invalid("scope");
  }

  /** An array of at most {@code max} canonical UUID strings. */
  public static List<UUID> uuidList(JsonNode node, String fieldName, int max) {
    if (node == null || !node.isArray() || node.size() > max) {
      throw invalid(fieldName);
    }
    List<UUID> out = new ArrayList<>();
    for (JsonNode item : node) {
      UUID id = uuid(item);
      if (id == null) {
        throw invalid(fieldName);
      }
      out.add(id);
    }
    return out;
  }

  /** An array of canonical UUID strings, any length. */
  public static List<UUID> uuidList(JsonNode node, String fieldName) {
    return uuidList(node, fieldName, Integer.MAX_VALUE);
  }

  /**
   * The {@code changes} array of a move request: 1–{@code max} objects that carry {@code fromField}
   * and {@code toField}, not {@code rejectedField}, and a distinct participant each.
   */
  public static List<Move> changes(
      JsonNode body, int max, String fromField, String toField, String rejectedField) {
    JsonNode node = field(body, "changes");
    if (node == null || !node.isArray() || node.isEmpty() || node.size() > max) {
      throw invalid("changes");
    }
    List<Move> out = new ArrayList<>();
    Set<UUID> seen = new LinkedHashSet<>();
    for (JsonNode item : node) {
      if (!item.isObject()
          || !item.has(fromField)
          || !item.has(toField)
          || (rejectedField != null && item.has(rejectedField))) {
        throw invalid("changes");
      }
      UUID participantId = uuid(item.get("participantId"));
      if (participantId == null || !seen.add(participantId)) {
        throw invalid("changes");
      }
      out.add(
          new Move(
              participantId,
              nullableUuid(item.get(fromField), "changes"),
              nullableUuid(item.get(toField), "changes"),
              item));
    }
    return out;
  }

  /** A JSON null reads as null; anything else must be a canonical UUID string. */
  public static UUID nullableUuid(JsonNode node, String fieldName) {
    if (node.isNull()) {
      return null;
    }
    UUID id = uuid(node);
    if (id == null) {
      throw invalid(fieldName);
    }
    return id;
  }

  /** A canonical UUID string, or null when the node is missing, not text or not canonical. */
  public static UUID uuid(JsonNode node) {
    if (node == null || !node.isString()) {
      return null;
    }
    try {
      UUID id = UUID.fromString(node.asString());
      return id.toString().equalsIgnoreCase(node.asString()) ? id : null;
    } catch (IllegalArgumentException malformed) {
      return null;
    }
  }
}
