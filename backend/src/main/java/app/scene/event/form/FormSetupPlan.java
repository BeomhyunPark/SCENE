package app.scene.event.form;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.JsonNodeFactory;
import tools.jackson.databind.node.ObjectNode;

/**
 * Fits the stored questions to a newly generated set (DEC-070). Missing questions are added. A
 * question the setup no longer wants is removed when nothing was submitted, the operator did not
 * touch it, and no kept question points at it; otherwise it is hidden and marked inactive. Text the
 * operator changed stays. On a locked form the DEC-068 rules hold: an option is hidden instead of
 * removed, and a changed condition is {@code FIELD_LOCKED}.
 */
public final class FormSetupPlan {

  private final List<FieldDefinition> fields;
  private final Set<UUID> added;
  private final Set<UUID> removed;
  private final Set<UUID> rescoped;

  private FormSetupPlan(
      List<FieldDefinition> fields, Set<UUID> added, Set<UUID> removed, Set<UUID> rescoped) {
    this.fields = fields;
    this.added = added;
    this.removed = removed;
    this.rescoped = rescoped;
  }

  /** Every kept field in its new order, positions renumbered from 0. */
  public List<FieldDefinition> fields() {
    return fields;
  }

  /** Field ids in {@link #fields} that are not stored yet. */
  public Set<UUID> added() {
    return added;
  }

  /** Stored field ids to delete. */
  public Set<UUID> removed() {
    return removed;
  }

  /**
   * Questions the setup does not make whose condition on 구분 changed: dropped because 구분 was turned
   * off, so they are asked of everyone again (#1303), or 또래 narrowed to 참가자 (#1384).
   */
  public Set<UUID> rescoped() {
    return rescoped;
  }

  public static FormSetupPlan of(
      List<FieldDefinition> current,
      List<FormPreset.Question> ideal,
      boolean locked,
      Function<String, UUID> ids) {
    return of(current, ideal, locked, ids, 1);
  }

  /** {@code version} is the setup's: from 2 on, 또래 is asked of 참가자 only while 구분 is asked. */
  public static FormSetupPlan of(
      List<FieldDefinition> current,
      List<FormPreset.Question> ideal,
      boolean locked,
      Function<String, UUID> ids,
      int version) {
    Map<String, FieldDefinition> byKey = new HashMap<>();
    for (FieldDefinition field : current) {
      if (field.isPreset()) {
        byKey.put(field.presetKey(), field);
      }
    }
    Map<UUID, FieldDefinition> next = new LinkedHashMap<>();
    List<FieldDefinition> fresh = new ArrayList<>();
    Set<String> wanted = new HashSet<>();
    for (FormPreset.Question question : ideal) {
      wanted.add(question.key());
      FieldDefinition existing = byKey.get(question.key());
      if (existing == null) {
        fresh.add(created(question, ids.apply(question.key())));
      } else {
        next.put(existing.fieldId(), merged(existing, question, locked));
      }
    }

    // #1303: 구분 turned off. A question asked only of 참가자 is asked of everyone again; with
    // applications in, a stored condition cannot change.
    Set<UUID> rescoped = new HashSet<>();
    FieldDefinition role = byKey.get(ROLE);
    if (role != null && !wanted.contains(ROLE)) {
      for (FieldDefinition field : current) {
        JsonNode condition = field.showWhen();
        if (field.isPreset() || !pointsAt(condition, role.fieldId())) {
          continue;
        }
        if (locked) {
          throw new SceneException(ErrorCode.FIELD_LOCKED);
        }
        next.put(field.fieldId(), field.withShowWhen(without(condition, role.fieldId())));
        rescoped.add(field.fieldId());
      }
    }

    // #1384: 또래 of a form for children is the child's age or grade, so a 교사 is not asked it.
    if (version >= 2 && wanted.contains(ROLE) && !locked) {
      for (FieldDefinition field : current) {
        if (COHORT.equals(field.systemKey()) && field.showWhen() == null) {
          next.put(field.fieldId(), field.withShowWhen(ofParticipants(ids.apply(ROLE))));
          rescoped.add(field.fieldId());
        }
      }
    }

    // Questions the setup turned off. Delete what is safe to delete, hide the rest.
    Set<UUID> removable = new HashSet<>();
    for (FieldDefinition field : current) {
      if (field.isPreset() && !wanted.contains(field.presetKey())) {
        if (!locked && untouched(field)) {
          removable.add(field.fieldId());
        }
        next.put(field.fieldId(), inactive(field));
      }
    }
    boolean changed = true;
    while (changed) {
      changed = false;
      for (FieldDefinition field : current) {
        if (removable.contains(field.fieldId())) {
          continue;
        }
        FieldDefinition kept = next.getOrDefault(field.fieldId(), field);
        for (UUID target : targets(kept)) {
          changed |= removable.remove(target);
        }
      }
    }

    List<FieldDefinition> ordered = new ArrayList<>();
    for (FieldDefinition field : current) {
      if (!removable.contains(field.fieldId())) {
        ordered.add(next.getOrDefault(field.fieldId(), field));
      }
    }
    Set<UUID> added = new HashSet<>();
    for (FieldDefinition field : fresh) {
      ordered.add(insertIndex(ordered, field), field);
      added.add(field.fieldId());
    }
    List<FieldDefinition> numbered = renumber(roleFirst(ordered));
    if (!valid(numbered)) {
      numbered = renumber(roleFirst(canonical(ordered)));
      if (!valid(numbered)) {
        // A hand-made question depends on something this setup takes away.
        throw new SceneException(ErrorCode.CONFLICT);
      }
    }
    return new FormSetupPlan(numbered, added, removable, rescoped);
  }

  private static final String ROLE = "ROLE";
  private static final String COHORT = "COHORT";

  private static JsonNode ofParticipants(UUID role) {
    ObjectNode out = JsonNodeFactory.instance.objectNode();
    out.put("fieldId", role.toString());
    out.putArray("optionIds").add(FormPreset.ROLE_PARTICIPANT);
    return out;
  }

  /**
   * 구분 leads the form when a basic question before it is asked by it (#1384): who is applying is
   * settled before their name.
   */
  private static List<FieldDefinition> roleFirst(List<FieldDefinition> ordered) {
    FieldDefinition role = null;
    boolean late = false;
    for (FieldDefinition field : ordered) {
      if (ROLE.equals(field.presetKey())) {
        role = field;
      } else if (role == null && field.isSystem() && field.showWhen() != null) {
        late = true;
      }
    }
    if (role == null || !late) {
      return ordered;
    }
    List<FieldDefinition> out = new ArrayList<>(ordered);
    out.remove(role);
    out.add(0, role);
    return out;
  }

  private static boolean pointsAt(JsonNode condition, UUID target) {
    for (JsonNode clause : FieldRules.clauses(condition)) {
      if (target.toString().equals(clause.get("fieldId").asString())) {
        return true;
      }
    }
    return false;
  }

  /** {@code condition} without its clauses on {@code target}: null when none is left. */
  private static JsonNode without(JsonNode condition, UUID target) {
    List<JsonNode> rest = new ArrayList<>();
    for (JsonNode clause : FieldRules.clauses(condition)) {
      if (!target.toString().equals(clause.get("fieldId").asString())) {
        rest.add(clause);
      }
    }
    if (rest.isEmpty()) {
      return null;
    }
    if (rest.size() == 1) {
      return rest.get(0);
    }
    ObjectNode out = JsonNodeFactory.instance.objectNode();
    ArrayNode list = out.putArray(condition.has("allOf") ? "allOf" : "anyOf");
    rest.forEach(list::add);
    return out;
  }

  /** True when the operator left every generated text and the required switch as generated. */
  static boolean untouched(FieldDefinition field) {
    ObjectNode state = field.presetState();
    if (!Objects.equals(field.label(), text(state.get("label")))
        || !Objects.equals(field.description(), text(state.get("description")))
        || field.required() != state.get("required").booleanValue()
        || !Objects.equals(
            text(field.config().get("placeholder")), text(state.get("placeholder")))) {
      return false;
    }
    JsonNode labels = state.get("options");
    for (FieldDefinition.Option option : field.options()) {
      JsonNode label = labels.get(option.optionId());
      if (label != null && !label.asString().equals(option.label())) {
        return false;
      }
    }
    return true;
  }

  private static FieldDefinition created(FormPreset.Question question, UUID fieldId) {
    return new FieldDefinition(
        fieldId,
        FieldDefinition.CUSTOM,
        null,
        question.label(),
        0,
        question.type(),
        question.required(),
        question.description(),
        question.config(),
        question.showWhen(),
        false,
        question.key(),
        question.defaults());
  }

  /**
   * The stored question with the new structure. A text keeps the operator's wording when it differs
   * from what was generated last time; untouched text follows the new wording.
   */
  private static FieldDefinition merged(
      FieldDefinition existing, FormPreset.Question question, boolean locked) {
    ObjectNode before = existing.presetState();
    ObjectNode defaults = question.defaults();
    ObjectNode config = question.config().deepCopy();
    JsonNode showWhen = question.showWhen();
    if (locked) {
      if (existing.answerType() != question.type()) {
        throw new SceneException(ErrorCode.FIELD_LOCKED);
      }
      if (!Objects.equals(existing.showWhen(), showWhen)) {
        // The cell question follows the middle group list, which may grow after applications.
        showWhen =
            "CELL".equals(existing.presetKey()) ? widened(existing.showWhen(), showWhen) : null;
        if (showWhen == null) {
          throw new SceneException(ErrorCode.FIELD_LOCKED);
        }
      }
    }
    if (config.has("placeholder")) {
      String kept =
          keep(
              text(existing.config().get("placeholder")),
              text(before.get("placeholder")),
              text(config.get("placeholder")));
      if (kept == null) {
        config.putNull("placeholder");
      } else {
        config.put("placeholder", kept);
      }
    }
    JsonNode list = config.get("options");
    if (list != null) {
      ArrayNode options = (ArrayNode) list;
      Set<String> listed = new HashSet<>();
      for (JsonNode node : options) {
        ObjectNode option = (ObjectNode) node;
        String id = option.get("optionId").asString();
        listed.add(id);
        FieldDefinition.Option was = existing.option(id);
        if (was == null) {
          continue;
        }
        JsonNode condition = option.get("showWhen");
        if (locked && !Objects.equals(was.showWhen(), condition.isNull() ? null : condition)) {
          throw new SceneException(ErrorCode.FIELD_LOCKED);
        }
        option.put(
            "label",
            keep(was.label(), text(before.get("options").get(id)), option.get("label").asString()));
      }
      if (locked) {
        // DEC-068: an option that may hold answers is hidden, not removed.
        for (JsonNode node : existing.config().get("options")) {
          if (!listed.contains(node.get("optionId").asString())) {
            ObjectNode hiddenOption = (ObjectNode) node.deepCopy();
            hiddenOption.put("hidden", true);
            options.add(hiddenOption);
          }
        }
      }
    }
    boolean wasActive = Boolean.TRUE.equals(existing.presetActive());
    return new FieldDefinition(
        existing.fieldId(),
        existing.kind(),
        null,
        keep(existing.label(), text(before.get("label")), question.label()),
        existing.position(),
        question.type(),
        existing.required() == before.get("required").booleanValue()
            ? question.required()
            : existing.required(),
        keep(existing.description(), text(before.get("description")), question.description()),
        config,
        showWhen,
        wasActive && existing.hidden(),
        existing.presetKey(),
        defaults);
  }

  /**
   * {@code now} with the option ids of {@code before} kept, when both point at the same question by
   * option ids. Only more people see the question, and an option that was removed after
   * applications is hidden, not deleted, so its id stays. Null for any other change.
   */
  static JsonNode widened(JsonNode before, JsonNode now) {
    if (before == null
        || now == null
        || !before.has("optionIds")
        || !now.has("optionIds")
        || !before.get("fieldId").equals(now.get("fieldId"))) {
      return null;
    }
    ObjectNode out = (ObjectNode) now.deepCopy();
    ArrayNode ids = out.putArray("optionIds");
    Set<String> seen = new LinkedHashSet<>();
    for (JsonNode id : before.get("optionIds")) {
      seen.add(id.asString());
    }
    for (JsonNode id : now.get("optionIds")) {
      seen.add(id.asString());
    }
    seen.forEach(ids::add);
    return out;
  }

  private static FieldDefinition inactive(FieldDefinition field) {
    ObjectNode state = field.presetState().deepCopy();
    state.put("active", false);
    return new FieldDefinition(
        field.fieldId(),
        field.kind(),
        null,
        field.label(),
        field.position(),
        field.answerType(),
        field.required(),
        field.description(),
        field.config(),
        field.showWhen(),
        true,
        field.presetKey(),
        state);
  }

  private static String keep(String current, String generatedBefore, String generatedNow) {
    return Objects.equals(current, generatedBefore) ? generatedNow : current;
  }

  private static String text(JsonNode node) {
    return node == null || node.isNull() ? null : node.asString();
  }

  private static List<UUID> targets(FieldDefinition field) {
    List<UUID> out = new ArrayList<>();
    for (JsonNode clause : FieldRules.clauses(field.showWhen())) {
      out.add(UUID.fromString(clause.get("fieldId").asString()));
    }
    for (FieldDefinition.Option option : field.options()) {
      for (JsonNode clause : FieldRules.clauses(option.showWhen())) {
        out.add(UUID.fromString(clause.get("fieldId").asString()));
      }
    }
    return out;
  }

  /**
   * A new question goes right after the nearest generated question that comes before it in {@link
   * FormPreset#ORDER}. With none, it goes after the last SYSTEM question.
   */
  private static int insertIndex(List<FieldDefinition> ordered, FieldDefinition field) {
    int rank = FormPreset.ORDER.indexOf(field.presetKey());
    int after = -1;
    int lastSystem = -1;
    for (int index = 0; index < ordered.size(); index++) {
      FieldDefinition other = ordered.get(index);
      if (other.isSystem()) {
        lastSystem = index;
      }
      if (other.isPreset() && FormPreset.ORDER.indexOf(other.presetKey()) < rank) {
        after = index;
      }
    }
    return (after >= 0 ? after : lastSystem) + 1;
  }

  /** SYSTEM questions, then generated questions in preset order, then hand-made questions. */
  private static List<FieldDefinition> canonical(List<FieldDefinition> ordered) {
    List<FieldDefinition> out = new ArrayList<>();
    for (FieldDefinition field : ordered) {
      if (field.isSystem()) {
        out.add(field);
      }
    }
    for (String key : FormPreset.ORDER) {
      for (FieldDefinition field : ordered) {
        if (key.equals(field.presetKey())) {
          out.add(field);
        }
      }
    }
    for (FieldDefinition field : ordered) {
      if (!field.isSystem() && !field.isPreset()) {
        out.add(field);
      }
    }
    return out;
  }

  private static List<FieldDefinition> renumber(List<FieldDefinition> ordered) {
    List<FieldDefinition> out = new ArrayList<>();
    for (FieldDefinition field : ordered) {
      out.add(field.withPosition(out.size()));
    }
    return out;
  }

  private static boolean valid(List<FieldDefinition> fields) {
    try {
      FieldRules.checkConditions(fields);
      return true;
    } catch (SceneException exception) {
      return false;
    }
  }
}
