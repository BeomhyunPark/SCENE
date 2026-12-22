package app.scene.event.application;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.event.form.FieldDefinition;
import app.scene.event.form.FieldRules;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.JsonNodeFactory;
import tools.jackson.databind.node.ObjectNode;

/**
 * Checks one public submission against the form (DEC-068 §3–4 §4–5). Conditions are recalculated
 * from the submitted answers in position order. Answers to hidden questions and hidden options are
 * dropped, not rejected. Every other problem is {@code APPLICATION_VALIDATION_FAILED}.
 *
 * <p>An edit passes the previous revision's answers (#1018). A pick of an option the operator hid
 * after it was chosen stays: it is kept when sent back or left out, and only a new pick of a hidden
 * option is dropped. For an operator, a stored consent answer decides the conditions that point at
 * it. A question shown only through such a pick or consent is not on the edit screen, so when it is
 * left out it keeps its stored answer.
 */
public final class AnswerEvaluator {

  static final int OTHER_MAX = 200;
  static final int PHONE_DIGITS_MIN = 4;
  static final int COHORT_DIGITS = 2;
  private static final String COHORT = "COHORT";
  private static final String CONSENT = "CONSENT";
  private static final JsonNodeFactory NODES = JsonNodeFactory.instance;

  private AnswerEvaluator() {}

  /** One stored answer: the field and its normalized value. */
  public record Answer(UUID fieldId, String systemKey, ObjectNode value) {

    public String text() {
      return value.get("text").asString();
    }
  }

  /** Reads {@code {"answers": [...]}} and returns the answers to store, in position order. */
  public static List<Answer> evaluate(JsonNode body, List<FieldDefinition> fields) {
    return evaluate(body, fields, Map.of(), false);
  }

  /** A participant's edit: {@code previous} are the current revision's answers by field id. */
  public static List<Answer> evaluate(
      JsonNode body, List<FieldDefinition> fields, Map<UUID, JsonNode> previous) {
    return evaluate(body, fields, previous, false);
  }

  /**
   * The operator's check (DEC-088 §2): the same shapes, options, lengths, conditions and range as
   * {@link #evaluate}, but only the name and the phone are required, and consent questions are not
   * answered by an operator (a sent value is dropped like a hidden question's).
   */
  public static List<Answer> evaluateForOperator(JsonNode body, List<FieldDefinition> fields) {
    return evaluate(body, fields, Map.of(), true);
  }

  /** An operator's edit: {@code previous} are the current revision's answers by field id. */
  public static List<Answer> evaluateForOperator(
      JsonNode body, List<FieldDefinition> fields, Map<UUID, JsonNode> previous) {
    return evaluate(body, fields, previous, true);
  }

  /** A {@code YES_NO} question with {@code style: CONSENT} (DEC-069). */
  public static boolean isConsent(FieldDefinition field) {
    JsonNode style = field.config() == null ? null : field.config().get("style");
    return field.answerType() == app.scene.event.form.AnswerType.YES_NO
        && style != null
        && style.isString()
        && CONSENT.equals(style.asString());
  }

  private static List<Answer> evaluate(
      JsonNode body, List<FieldDefinition> fields, Map<UUID, JsonNode> previous, boolean operator) {
    Map<UUID, JsonNode> submitted = read(body);
    Map<UUID, ObjectNode> kept = new LinkedHashMap<>();
    List<Answer> answers = new ArrayList<>();
    // The answers as the edit screen had them: no stored picks of hidden options, no consent for
    // an operator, nothing behind those. A question shown only through them was not on screen.
    Map<UUID, ObjectNode> onScreen = new LinkedHashMap<>();
    // #1341: an answer that ends the form skips the questions after it, but not the name, the phone
    // and the other basic questions, nor a consent.
    boolean ended = false;
    for (FieldDefinition field : fields) {
      JsonNode raw = submitted.remove(field.fieldId());
      ObjectNode before = stored(previous.get(field.fieldId()));
      if (field.hidden()
          || !holds(field.showWhen(), kept)
          || (ended && !field.isSystem() && !isConsent(field))) {
        continue;
      }
      boolean offScreen = !holds(field.showWhen(), onScreen);
      if (operator && isConsent(field)) {
        // The participant's stored consent still opens the questions behind it (#1018).
        if (before != null) {
          kept.put(field.fieldId(), before);
        }
        continue;
      }
      ObjectNode value;
      if (raw != null) {
        value = normalize(field, raw, kept, before);
      } else if (offScreen) {
        value = before;
      } else {
        value = retired(field, before);
      }
      if (value == null) {
        if (operator ? identity(field) : field.required()) {
          throw invalid();
        }
        continue;
      }
      kept.put(field.fieldId(), value);
      answers.add(new Answer(field.fieldId(), field.systemKey(), value));
      ended = ended || ends(field, value);
      if (!offScreen) {
        onScreen.put(field.fieldId(), withoutRetired(field, value));
      }
    }
    if (!submitted.isEmpty()) {
      throw invalid();
    }
    checkRange(fields, kept);
    return answers;
  }

  /** True when the answer picks an option that ends the form (#1341). */
  static boolean ends(FieldDefinition field, ObjectNode value) {
    Set<String> ending = FieldRules.endingOptions(field.config());
    if (ending.isEmpty()) {
      return false;
    }
    JsonNode single = value.get("optionId");
    if (single != null && ending.contains(single.asString())) {
      return true;
    }
    JsonNode many = value.get("optionIds");
    if (many != null) {
      for (JsonNode id : many) {
        if (ending.contains(id.asString())) {
          return true;
        }
      }
    }
    return false;
  }

  /** The name and the phone: an operator must still give them (DEC-088 §2). */
  private static boolean identity(FieldDefinition field) {
    return field.isSystem()
        && ("NAME".equals(field.systemKey()) || "PHONE".equals(field.systemKey()));
  }

  /** DEC-074: the departure slot may not come before the arrival slot. The same slot is fine. */
  private static void checkRange(List<FieldDefinition> fields, Map<UUID, ObjectNode> kept) {
    String arrival = null;
    String departure = null;
    List<String> order = null;
    for (FieldDefinition field : fields) {
      if ("DEPARTURE_SLOT".equals(field.presetKey())) {
        // Both questions list the slots in slot order (#1320: the columns may be the operator's).
        order = field.options().stream().map(FieldDefinition.Option::optionId).toList();
      }
      ObjectNode value = kept.get(field.fieldId());
      if (value == null || !value.path("optionId").isString()) {
        continue;
      }
      if ("ARRIVAL_SLOT".equals(field.presetKey())) {
        arrival = value.get("optionId").asString();
      } else if ("DEPARTURE_SLOT".equals(field.presetKey())) {
        departure = value.get("optionId").asString();
      }
    }
    if (arrival != null && departure != null && order != null) {
      int from = order.indexOf(arrival);
      int to = order.indexOf(departure);
      if (from >= 0 && to >= 0 && to < from) {
        throw invalid();
      }
    }
  }

  /** Each item is {@code fieldId} with either {@code text} (text questions) or {@code value}. */
  private static Map<UUID, JsonNode> read(JsonNode body) {
    if (body == null || !body.isObject()) {
      throw invalid();
    }
    for (String key : body.propertyNames()) {
      if (!"answers".equals(key)) {
        throw invalid();
      }
    }
    JsonNode answers = body.get("answers");
    if (answers == null || !answers.isArray()) {
      throw invalid();
    }
    Map<UUID, JsonNode> submitted = new LinkedHashMap<>();
    for (JsonNode answer : answers) {
      if (answer == null || !answer.isObject() || answer.size() != 2) {
        throw invalid();
      }
      JsonNode fieldId = answer.get("fieldId");
      JsonNode text = answer.get("text");
      JsonNode value = answer.get("value");
      if (fieldId == null || !fieldId.isString() || (text == null) == (value == null)) {
        throw invalid();
      }
      UUID id = FieldRules.uuid(fieldId.asString());
      if (id == null) {
        throw invalid();
      }
      JsonNode normalized = value;
      if (text != null) {
        if (!text.isString()) {
          throw invalid();
        }
        ObjectNode wrapped = NODES.objectNode();
        wrapped.put("text", text.asString());
        normalized = wrapped;
      }
      if (!normalized.isObject() || submitted.put(id, normalized) != null) {
        throw invalid();
      }
    }
    return submitted;
  }

  private static ObjectNode stored(JsonNode value) {
    return value instanceof ObjectNode object ? object.deepCopy() : null;
  }

  /** The answer without picks of hidden options, as an edit screen shows it. */
  private static ObjectNode withoutRetired(FieldDefinition field, ObjectNode value) {
    ObjectNode out = value.deepCopy();
    FieldDefinition.Option single =
        value.path("optionId").isString() ? field.option(value.get("optionId").asString()) : null;
    if (single != null && single.hidden()) {
      out.remove("optionId");
    }
    if (value.get("optionIds") instanceof ArrayNode ids) {
      ArrayNode shown = out.putArray("optionIds");
      for (JsonNode id : ids) {
        FieldDefinition.Option option = field.option(id.asString());
        if (option == null || !option.hidden()) {
          shown.add(id);
        }
      }
    }
    return out;
  }

  /** The stored picks of options the operator has hidden since (#1018). */
  private static List<String> retiredPicks(FieldDefinition field, ObjectNode before) {
    List<String> ids = new ArrayList<>();
    if (before == null) {
      return ids;
    }
    List<JsonNode> picks = new ArrayList<>();
    if (before.path("optionId").isString()) {
      picks.add(before.get("optionId"));
    }
    before.path("optionIds").forEach(picks::add);
    for (JsonNode id : picks) {
      FieldDefinition.Option option = id.isString() ? field.option(id.asString()) : null;
      if (option != null && option.hidden()) {
        ids.add(option.optionId());
      }
    }
    return ids;
  }

  /** A choice left out of an edit keeps its picks of hidden options, or is no answer. */
  private static ObjectNode retired(FieldDefinition field, ObjectNode before) {
    List<String> ids = retiredPicks(field, before);
    if (ids.isEmpty()) {
      return null;
    }
    ObjectNode out = NODES.objectNode();
    if (field.answerType() == app.scene.event.form.AnswerType.MULTI_CHOICE) {
      ids.forEach(out.putArray("optionIds")::add);
    } else {
      out.put("optionId", ids.get(0));
    }
    return out;
  }

  /** Null means "no answer": blank text, or every chosen option is hidden. */
  private static ObjectNode normalize(
      FieldDefinition field, JsonNode raw, Map<UUID, ObjectNode> kept, ObjectNode before) {
    ObjectNode config = field.config();
    return switch (field.answerType()) {
      case SHORT_TEXT, LONG_TEXT -> text(field, raw, config);
      case SINGLE_CHOICE, DROPDOWN -> single(field, raw, kept, before);
      case MULTI_CHOICE -> multi(field, raw, kept, before);
      case DATE -> date(raw, config);
      case DATE_RANGE -> range(raw, config);
      case NUMBER -> number(raw, config);
      case YES_NO -> yesNo(field, raw);
    };
  }

  private static ObjectNode text(FieldDefinition field, JsonNode raw, ObjectNode config) {
    only(raw, "text");
    JsonNode node = raw.get("text");
    if (node == null || !node.isString()) {
      throw invalid();
    }
    String text = node.asString().strip();
    if (text.isEmpty()) {
      return null;
    }
    if (text.length() > config.get("maxLength").intValue()) {
      throw invalid();
    }
    JsonNode format = config.get("format");
    String digits = digits(text);
    if (format != null && "PHONE".equals(format.asString()) && digits.length() < PHONE_DIGITS_MIN) {
      throw invalid();
    }
    if (format != null && "DIGITS".equals(format.asString()) && digits.length() != text.length()) {
      throw invalid();
    }
    // 또래 is the last two digits of the birth year, 00–99 (DEC-070). 나이 is one or two digits, and
    // 학년·소속 are short text (#1302): their config says so.
    if (COHORT.equals(field.systemKey())
        && (format == null || "DIGITS".equals(format.asString()))
        && digits.length() < config.path("minLength").asInt(COHORT_DIGITS)) {
      throw invalid();
    }
    ObjectNode out = NODES.objectNode();
    out.put("text", text);
    return out;
  }

  private static ObjectNode single(
      FieldDefinition field, JsonNode raw, Map<UUID, ObjectNode> kept, ObjectNode before) {
    if (raw.size() != 1) {
      throw invalid();
    }
    JsonNode optionId = raw.get("optionId");
    JsonNode other = raw.get("other");
    ObjectNode out = NODES.objectNode();
    if (optionId != null) {
      if (!optionId.isString()) {
        throw invalid();
      }
      FieldDefinition.Option option = field.option(optionId.asString());
      if (option == null) {
        throw invalid();
      }
      if (!visible(option, kept) && !retiredPicks(field, before).contains(option.optionId())) {
        return null;
      }
      out.put("optionId", option.optionId());
      return out;
    }
    String text = other(field, other);
    if (text == null) {
      return null;
    }
    out.put("other", text);
    return out;
  }

  private static ObjectNode multi(
      FieldDefinition field, JsonNode raw, Map<UUID, ObjectNode> kept, ObjectNode before) {
    for (String key : raw.propertyNames()) {
      if (!"optionIds".equals(key) && !"other".equals(key)) {
        throw invalid();
      }
    }
    JsonNode ids = raw.get("optionIds");
    if (ids == null || !ids.isArray()) {
      throw invalid();
    }
    ArrayNode chosen = NODES.arrayNode();
    Set<String> seen = new HashSet<>();
    for (JsonNode id : ids) {
      if (!id.isString() || !seen.add(id.asString())) {
        throw invalid();
      }
      FieldDefinition.Option option = field.option(id.asString());
      if (option == null) {
        throw invalid();
      }
      if (visible(option, kept)) {
        chosen.add(option.optionId());
      }
    }
    // Hidden options are never added above, so a stored pick of one is added back once.
    retiredPicks(field, before).forEach(chosen::add);
    String other = raw.has("other") ? other(field, raw.get("other")) : null;
    int count = chosen.size() + (other == null ? 0 : 1);
    if (count == 0) {
      return null;
    }
    ObjectNode config = field.config();
    JsonNode max = config.get("maxSelect");
    if (count < config.get("minSelect").intValue()
        || (max != null && !max.isNull() && count > max.intValue())) {
      throw invalid();
    }
    ObjectNode out = NODES.objectNode();
    out.set("optionIds", chosen);
    if (other != null) {
      out.put("other", other);
    }
    return out;
  }

  /** "기타(직접입력)". Allowed only when the question turns it on. Blank is no answer. */
  private static String other(FieldDefinition field, JsonNode node) {
    JsonNode allow = field.config().get("allowOther");
    if (node == null || !node.isString() || allow == null || !allow.booleanValue()) {
      throw invalid();
    }
    String text = node.asString().strip();
    if (text.length() > OTHER_MAX) {
      throw invalid();
    }
    return text.isEmpty() ? null : text;
  }

  private static ObjectNode date(JsonNode raw, ObjectNode config) {
    String key = config.get("includeTime").booleanValue() ? "dateTime" : "date";
    only(raw, key);
    String value = temporal(raw.get(key), config);
    ObjectNode out = NODES.objectNode();
    out.put(key, value);
    return out;
  }

  private static ObjectNode range(JsonNode raw, ObjectNode config) {
    only(raw, "start", "end");
    String start = temporal(raw.get("start"), config);
    String end = temporal(raw.get("end"), config);
    if (start.compareTo(end) > 0) {
      throw invalid();
    }
    ObjectNode out = NODES.objectNode();
    out.put("start", start);
    out.put("end", end);
    return out;
  }

  /** Fixed-width ISO text compares in time order, so bounds use string comparison. */
  private static String temporal(JsonNode node, ObjectNode config) {
    if (node == null || !node.isString()) {
      throw invalid();
    }
    String value = node.asString();
    try {
      if (config.get("includeTime").booleanValue()) {
        LocalDateTime.parse(value, FieldRules.DATE_TIME);
      } else {
        LocalDate.parse(value);
      }
    } catch (DateTimeParseException exception) {
      throw invalid();
    }
    JsonNode min = config.get("min");
    JsonNode max = config.get("max");
    if ((min != null && !min.isNull() && value.compareTo(min.asString()) < 0)
        || (max != null && !max.isNull() && value.compareTo(max.asString()) > 0)) {
      throw invalid();
    }
    return value;
  }

  private static ObjectNode number(JsonNode raw, ObjectNode config) {
    only(raw, "number");
    JsonNode node = raw.get("number");
    if (node == null || !node.isIntegralNumber()) {
      throw invalid();
    }
    long value = node.longValue();
    JsonNode min = config.get("min");
    JsonNode max = config.get("max");
    if (Math.abs(value) > 1_000_000_000L
        || (min != null && !min.isNull() && value < min.longValue())
        || (max != null && !max.isNull() && value > max.longValue())) {
      throw invalid();
    }
    ObjectNode out = NODES.objectNode();
    out.put("number", value);
    return out;
  }

  /** A required consent question must be checked. */
  private static ObjectNode yesNo(FieldDefinition field, JsonNode raw) {
    only(raw, "value");
    JsonNode node = raw.get("value");
    if (node == null || !node.isBoolean()) {
      throw invalid();
    }
    boolean value = node.booleanValue();
    JsonNode style = field.config().get("style");
    if (!value && field.required() && style != null && "CONSENT".equals(style.asString())) {
      throw invalid();
    }
    ObjectNode out = NODES.objectNode();
    out.put("value", value);
    return out;
  }

  private static boolean visible(FieldDefinition.Option option, Map<UUID, ObjectNode> kept) {
    return !option.hidden() && holds(option.showWhen(), kept);
  }

  /**
   * A target that is hidden or unanswered is not in {@code kept}, so a clause on it is false, and a
   * {@code not} clause on it is true.
   */
  static boolean holds(JsonNode condition, Map<UUID, ObjectNode> kept) {
    if (condition == null) {
      return true;
    }
    boolean all = condition.has("allOf");
    for (JsonNode clause : FieldRules.clauses(condition)) {
      if (clauseHolds(clause, kept) != all) {
        return !all;
      }
    }
    return all;
  }

  private static boolean clauseHolds(JsonNode condition, Map<UUID, ObjectNode> kept) {
    boolean picked = picked(condition, kept);
    JsonNode not = condition.get("not");
    return not != null && not.booleanValue() ? !picked : picked;
  }

  private static boolean picked(JsonNode condition, Map<UUID, ObjectNode> kept) {
    ObjectNode answer = kept.get(UUID.fromString(condition.get("fieldId").asString()));
    if (answer == null) {
      return false;
    }
    JsonNode equals = condition.get("equals");
    if (equals != null) {
      JsonNode value = answer.get("value");
      return value != null && value.booleanValue() == equals.booleanValue();
    }
    Set<String> wanted = new HashSet<>();
    for (JsonNode id : condition.get("optionIds")) {
      wanted.add(id.asString());
    }
    JsonNode single = answer.get("optionId");
    if (single != null) {
      return wanted.contains(single.asString());
    }
    JsonNode many = answer.get("optionIds");
    if (many != null) {
      for (JsonNode id : many) {
        if (wanted.contains(id.asString())) {
          return true;
        }
      }
    }
    return false;
  }

  private static void only(JsonNode raw, String... keys) {
    if (raw.size() != keys.length) {
      throw invalid();
    }
    for (String key : keys) {
      if (!raw.has(key)) {
        throw invalid();
      }
    }
  }

  static String digits(String text) {
    StringBuilder digits = new StringBuilder();
    for (int i = 0; i < text.length(); i++) {
      char character = text.charAt(i);
      if (character >= '0' && character <= '9') {
        digits.append(character);
      }
    }
    return digits.toString();
  }

  private static SceneException invalid() {
    return new SceneException(ErrorCode.APPLICATION_VALIDATION_FAILED);
  }
}
