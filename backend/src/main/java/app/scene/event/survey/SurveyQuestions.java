package app.scene.event.survey;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.event.form.AnswerType;
import app.scene.event.form.FieldDefinition;
import app.scene.event.form.FieldRules;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.JsonNodeFactory;
import tools.jackson.databind.node.ObjectNode;

/**
 * Survey questions as form fields (DEC-116 §2). Each question is a CUSTOM {@link FieldDefinition}
 * checked by {@link FieldRules}, so the nine types, their settings and {@code showWhen} work as on
 * the registration form. Hiding is not used: before any response a question is deleted instead.
 */
public final class SurveyQuestions {

  /** At most this many questions; the recommended set has four. */
  public static final int MAX = 20;

  private static final JsonNodeFactory NODES = JsonNodeFactory.instance;

  private SurveyQuestions() {}

  /**
   * The recommended set (DEC-116 §2): overall satisfaction 1–5, the best part, what fell short, and
   * whether they would come again. Ids are derived from the event, so every read of an unsaved
   * survey shows the same ids and a first save may keep them.
   */
  public static List<FieldDefinition> defaults(UUID eventId) {
    List<FieldDefinition> out = new ArrayList<>();
    ObjectNode scale = NODES.objectNode();
    ArrayNode options = scale.putArray("options");
    for (int i = 1; i <= 5; i++) {
      ObjectNode option = options.addObject();
      option.put("optionId", "opt_score" + i);
      option.put("label", Integer.toString(i));
      option.putNull("group");
      option.put("hidden", false);
      option.putNull("showWhen");
    }
    scale.put("allowOther", false);
    scale.put("display", "BUTTONS");
    out.add(question(id(eventId, "overall"), "전체 만족도", 0, AnswerType.SINGLE_CHOICE, true, scale));
    out.add(
        question(
            id(eventId, "best"),
            "좋았던 프로그램",
            1,
            AnswerType.LONG_TEXT,
            false,
            FieldRules.config(AnswerType.LONG_TEXT, null, null)));
    out.add(
        question(
            id(eventId, "regret"),
            "아쉬운 점",
            2,
            AnswerType.LONG_TEXT,
            false,
            FieldRules.config(AnswerType.LONG_TEXT, null, null)));
    out.add(
        question(
            id(eventId, "again"),
            "다음에도 참여하고 싶으신가요?",
            3,
            AnswerType.YES_NO,
            true,
            FieldRules.config(AnswerType.YES_NO, null, null)));
    return out;
  }

  /** Reads the stored array. */
  public static List<FieldDefinition> read(JsonMapper json, String stored) {
    List<FieldDefinition> out = new ArrayList<>();
    JsonNode list = json.readTree(stored);
    int position = 0;
    for (JsonNode node : list) {
      JsonNode description = node.get("description");
      JsonNode showWhen = node.get("showWhen");
      out.add(
          FieldDefinition.custom(
              UUID.fromString(node.get("fieldId").asString()),
              node.get("label").asString(),
              position++,
              AnswerType.parse(node.get("answerType").asString()),
              node.get("required").booleanValue(),
              description == null || description.isNull() ? null : description.asString(),
              (ObjectNode) node.get("config"),
              showWhen == null || showWhen.isNull() ? null : showWhen,
              false));
    }
    return out;
  }

  /** The array to store. */
  public static String write(JsonMapper json, List<FieldDefinition> questions) {
    ArrayNode out = NODES.arrayNode();
    for (FieldDefinition question : questions) {
      ObjectNode node = out.addObject();
      node.put("fieldId", question.fieldId().toString());
      node.put("label", question.label());
      node.put("answerType", question.answerType().name());
      node.put("required", question.required());
      if (question.description() == null) {
        node.putNull("description");
      } else {
        node.put("description", question.description());
      }
      node.set("config", question.config());
      node.set("showWhen", question.showWhen() == null ? NODES.nullNode() : question.showWhen());
    }
    return json.writeValueAsString(out);
  }

  /**
   * Checks {@code {"questions": [...]}} against the current list. A question with a {@code fieldId}
   * must be one of {@code current}; without one it is new. Option ids follow the form rule (known
   * or absent). With {@code locked} (responses exist) the form's lock applies (DEC-068): no type
   * change, no option removed, no condition changed, no question removed. Wording, required, order
   * and new questions and options stay open.
   */
  public static List<FieldDefinition> parse(
      JsonNode body, List<FieldDefinition> current, boolean locked) {
    JsonNode list = body == null || !body.isObject() ? null : body.get("questions");
    if (list == null || !list.isArray() || list.isEmpty() || list.size() > MAX) {
      throw FieldRules.invalid("questions");
    }
    Map<UUID, FieldDefinition> byId = new HashMap<>();
    for (FieldDefinition question : current) {
      byId.put(question.fieldId(), question);
    }
    Set<UUID> seen = new HashSet<>();
    List<FieldDefinition> out = new ArrayList<>();
    for (JsonNode node : list) {
      if (node == null || !node.isObject()) {
        throw FieldRules.invalid("questions");
      }
      FieldDefinition before = null;
      UUID fieldId;
      JsonNode idNode = node.get("fieldId");
      if (idNode == null || idNode.isNull()) {
        fieldId = UUID.randomUUID();
      } else {
        fieldId = idNode.isString() ? FieldRules.uuid(idNode.asString()) : null;
        before = fieldId == null ? null : byId.get(fieldId);
        if (before == null) {
          throw FieldRules.invalid("questions");
        }
      }
      if (!seen.add(fieldId)) {
        throw FieldRules.invalid("questions");
      }
      String label = FieldRules.label(node.get("label"));
      AnswerType type = FieldRules.answerType(node.get("answerType"));
      boolean required = FieldRules.bool(node.get("required"), "required");
      String description = FieldRules.description(node.get("description"));
      ObjectNode config = FieldRules.config(type, node.get("config"), before);
      JsonNode showWhen = FieldRules.showWhen(node.get("showWhen"), "showWhen");
      if (locked && before != null) {
        if (before.answerType() != type
            || FieldRules.removesOption(before, config)
            || FieldRules.changesOptionCondition(before, config)
            || !Objects.equals(before.showWhen(), showWhen)) {
          throw new SceneException(ErrorCode.FIELD_LOCKED);
        }
      }
      out.add(
          FieldDefinition.custom(
              fieldId, label, out.size(), type, required, description, config, showWhen, false));
    }
    if (locked && !seen.containsAll(byId.keySet())) {
      throw new SceneException(ErrorCode.FIELD_LOCKED);
    }
    FieldRules.checkConditions(out);
    return out;
  }

  private static FieldDefinition question(
      UUID id, String label, int position, AnswerType type, boolean required, ObjectNode config) {
    return FieldDefinition.custom(id, label, position, type, required, null, config, null, false);
  }

  private static UUID id(UUID eventId, String key) {
    return UUID.nameUUIDFromBytes(
        ("survey:" + eventId + ":" + key).getBytes(StandardCharsets.UTF_8));
  }
}
