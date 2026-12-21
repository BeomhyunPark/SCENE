package app.scene.event.application;

import app.scene.event.form.FormFieldRow;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import tools.jackson.databind.JsonNode;

/**
 * The guardian's name on a submitted application, found by label like {@link AllergyAnswers}: the
 * first visible short text question whose label has 보호자 and 이름 (the 보호자 question bundle, or an
 * operator's own). The 귀가 desk shows it so the person picking a child up can be matched to the
 * guardian the form named (#1229, DEC-133). The guardian's phone is never part of it.
 */
final class GuardianAnswers {

  private static final int MAX_LENGTH = 50;

  private GuardianAnswers() {}

  /** The 보호자 이름 question of the form, or null when it has none. */
  static UUID fieldId(List<FormFieldRow> fields) {
    for (FormFieldRow field : fields) {
      String label = field.label();
      if ("SHORT_TEXT".equals(field.answerType())
          && !field.hidden()
          && label != null
          && label.contains("보호자")
          && label.contains("이름")) {
        return field.fieldId();
      }
    }
    return null;
  }

  /** The answer (one line, cut to 50 characters), or null when there is none. */
  static String of(Map<UUID, JsonNode> answers, UUID fieldId) {
    if (fieldId == null) {
      return null;
    }
    JsonNode answer = answers.get(fieldId);
    JsonNode text = answer == null ? null : answer.get("text");
    if (text == null || !text.isString()) {
      return null;
    }
    String value = text.asString().replaceAll("\\s+", " ").strip();
    if (value.isEmpty()) {
      return null;
    }
    return value.length() <= MAX_LENGTH ? value : value.substring(0, MAX_LENGTH - 1) + "…";
  }
}
