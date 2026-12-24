package app.scene.event.question;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import java.util.Map;
import tools.jackson.databind.JsonNode;

/** Reading the text fields of 질문 bodies. */
final class QuestionTexts {

  static final int BODY_MAX = 1000;
  static final int FAQ_QUESTION_MAX = 200;

  private QuestionTexts() {}

  static JsonNode object(JsonNode body, String field) {
    if (body == null || !body.isObject()) {
      throw invalid(field);
    }
    return body;
  }

  /** Required text, stripped, 1 to {@code max} code points. */
  static String required(JsonNode node, int max, String field) {
    if (node == null || !node.isString()) {
      throw invalid(field);
    }
    String value = node.asString().strip();
    if (value.isEmpty() || value.codePointCount(0, value.length()) > max) {
      throw invalid(field);
    }
    return value;
  }

  static SceneException invalid(String field) {
    return new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", field));
  }
}
