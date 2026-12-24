package app.scene.event.form;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * 동의 questions close the form (DEC-148): every 동의 체크 question reads last, the general 개인정보 one
 * after the others, wherever it is stored. A consent that another question's condition points at
 * stays where it is, since a condition points earlier.
 */
final class ConsentOrder {

  private static final String GENERAL = "CONSENT";
  private static final JsonMapper JSON = JsonMapper.builder().build();

  private ConsentOrder() {}

  /** {@code rows} in stored order, the consents moved to the end and positions counted again. */
  static List<FormFieldRow> pin(List<FormFieldRow> rows) {
    Set<String> targets = new HashSet<>();
    for (FormFieldRow row : rows) {
      collectTargets(read(row.showWhen()), targets);
      collectTargets(read(row.config()), targets);
    }
    List<FormFieldRow> ordered = new ArrayList<>(rows);
    ordered.sort(Comparator.comparingInt(row -> rank(row, targets)));
    List<FormFieldRow> out = new ArrayList<>(ordered.size());
    for (int index = 0; index < ordered.size(); index++) {
      out.add(ordered.get(index).withPosition(index));
    }
    return out;
  }

  private static int rank(FormFieldRow row, Set<String> targets) {
    if (!isConsent(row) || targets.contains(row.fieldId().toString())) {
      return 0;
    }
    return GENERAL.equals(row.presetKey()) ? 2 : 1;
  }

  private static boolean isConsent(FormFieldRow row) {
    JsonNode config = read(row.config());
    return AnswerType.YES_NO.name().equals(row.answerType())
        && config != null
        && GENERAL.equals(config.path("style").asString(""));
  }

  /** Every {@code fieldId} a condition names, in {@code showWhen} or on an option. */
  private static void collectTargets(JsonNode node, Set<String> targets) {
    if (node == null) {
      return;
    }
    if (node.hasNonNull("fieldId")) {
      targets.add(node.get("fieldId").asString());
    }
    for (JsonNode child : node) {
      collectTargets(child, targets);
    }
  }

  private static JsonNode read(String text) {
    return text == null ? null : JSON.readTree(text);
  }
}
