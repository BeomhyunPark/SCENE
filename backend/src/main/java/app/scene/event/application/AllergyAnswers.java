package app.scene.event.application;

import app.scene.event.form.FormFieldRow;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import tools.jackson.databind.JsonNode;

/**
 * The allergy answer of a submitted application, found by label like the sheet AI's private labels
 * (SheetContext.PRIVATE_LABELS): a visible text question whose label has 알레르기 (the "알레르기·복용약"
 * question bundle, or an operator's own). No stored column: the answer stays in the application.
 * "없음" style answers read as no allergy.
 */
final class AllergyAnswers {

  private static final int MAX_LENGTH = 100;
  private static final Set<String> NONE =
      Set.of(
          "없음",
          "없어요",
          "없습니다",
          "해당없음",
          "해당 없음",
          "해당사항없음",
          "해당 사항 없음",
          "무",
          "x",
          "-",
          "no",
          "none",
          "n/a");

  private AllergyAnswers() {}

  /** Visible 알레르기 text questions of the form. */
  static List<UUID> fieldIds(List<FormFieldRow> fields) {
    List<UUID> ids = new ArrayList<>();
    for (FormFieldRow field : fields) {
      boolean text =
          "SHORT_TEXT".equals(field.answerType()) || "LONG_TEXT".equals(field.answerType());
      if (text && !field.hidden() && field.label() != null && field.label().contains("알레르기")) {
        ids.add(field.fieldId());
      }
    }
    return ids;
  }

  /** The answer text (one line, cut to 100 characters), or null when there is none. */
  static String of(Map<UUID, JsonNode> answers, List<UUID> fieldIds) {
    List<String> parts = new ArrayList<>();
    for (UUID fieldId : fieldIds) {
      JsonNode answer = answers.get(fieldId);
      JsonNode text = answer == null ? null : answer.get("text");
      if (text == null || !text.isString()) {
        continue;
      }
      String value = text.asString().replaceAll("\\s+", " ").strip();
      if (!value.isEmpty() && !NONE.contains(value.toLowerCase())) {
        parts.add(value);
      }
    }
    if (parts.isEmpty()) {
      return null;
    }
    String joined = String.join(" / ", parts);
    return joined.length() <= MAX_LENGTH ? joined : joined.substring(0, MAX_LENGTH - 1) + "…";
  }
}
