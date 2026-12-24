package app.scene.event.form;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import java.util.Map;
import tools.jackson.databind.JsonNode;

/**
 * The body of the form's two notices: the start notice above the questions (#1374) and the
 * completion notice after submit (#406, DEC-070 follow-up). A notice is plain text: line breaks are
 * kept as LF, links stay as typed, and nothing is read as HTML. CRLF and CR become LF, leading and
 * trailing blank space is dropped, and an empty notice is stored as null.
 */
public final class FormNotice {

  /** Code points after normalizing, same as the database check. */
  public static final int MAX = 1000;

  static final String START = "startNotice";
  static final String COMPLETION = "completionNotice";

  private FormNotice() {}

  /** The body is {@code field} only: a string or null. */
  public static String parse(JsonNode body, String field) {
    if (body == null || !body.isObject()) {
      throw invalid(field);
    }
    for (String key : body.propertyNames()) {
      if (!field.equals(key)) {
        throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", key));
      }
    }
    if (!body.has(field)) {
      throw invalid(field);
    }
    JsonNode value = body.get(field);
    if (value.isNull()) {
      return null;
    }
    if (!value.isString()) {
      throw invalid(field);
    }
    return normalize(value.asString(), field);
  }

  static String normalize(String raw, String field) {
    String text = raw.replace("\r\n", "\n").replace('\r', '\n').strip();
    if (text.isEmpty()) {
      return null;
    }
    for (int i = 0; i < text.length(); i++) {
      char c = text.charAt(i);
      if (Character.isISOControl(c) && c != '\n' && c != '\t') {
        throw invalid(field);
      }
    }
    if (text.codePointCount(0, text.length()) > MAX) {
      throw invalid(field);
    }
    return text;
  }

  private static SceneException invalid(String field) {
    return new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", field));
  }
}
