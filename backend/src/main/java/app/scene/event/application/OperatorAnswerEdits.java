package app.scene.event.application;

import app.scene.common.error.SceneException;
import app.scene.event.form.FieldDefinition;
import app.scene.event.form.FormFieldRow;
import app.scene.event.form.FormRepository;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

/**
 * A change to a few answers of one application (DEC-179): what the answers would be after an
 * operator's edit, and the body {@link OperatorApplicationEditService#revise} takes. An operator's
 * edit sends every answer, since one left out is removed; here the caller names only the changed
 * ones and the rest go back as they are stored.
 */
@Component
public class OperatorAnswerEdits {

  private static final String SUBMITTED = "SUBMITTED";

  private final ApplicationRevisions revisions;
  private final FormRepository forms;
  private final JsonMapper json;

  OperatorAnswerEdits(ApplicationRevisions revisions, FormRepository forms, JsonMapper json) {
    this.revisions = revisions;
    this.forms = forms;
    this.json = json;
  }

  /** The current revision of one participant with its form's questions and its stored answers. */
  public record Current(
      UUID applicationId,
      int revision,
      List<FieldDefinition> fields,
      Map<UUID, JsonNode> answers) {}

  /** Empty when the participant has no submitted application (withdrawn, waiting, unknown). */
  public Optional<Current> current(UUID spaceId, UUID eventId, UUID participantId) {
    ApplicationRevisionRow row = revisions.findCurrent(spaceId, eventId, participantId);
    if (row == null || !SUBMITTED.equals(row.status())) {
      return Optional.empty();
    }
    return Optional.of(
        new Current(
            row.applicationId(),
            row.revision(),
            fields(spaceId, eventId, row.formId()),
            revisions.answers(spaceId, eventId, row.applicationId())));
  }

  /** The form's questions in position order, hidden ones included. */
  public List<FieldDefinition> fields(UUID spaceId, UUID eventId, UUID formId) {
    List<FieldDefinition> fields = new ArrayList<>();
    for (FormFieldRow row : forms.findFields(spaceId, eventId, formId)) {
      fields.add(FieldDefinition.from(row, json));
    }
    return fields;
  }

  /**
   * The stored answers after an operator's edit that sets {@code changes} (a null value removes the
   * answer), by the rules of that edit: answers behind a condition that no longer holds are gone,
   * hidden and consent answers stay. Empty when the edit would be refused.
   */
  public Optional<Map<UUID, JsonNode>> after(Current current, Map<UUID, JsonNode> changes) {
    ObjectNode body = json.createObjectNode();
    body.set("answers", answers(current, changes));
    List<AnswerEvaluator.Answer> evaluated;
    try {
      evaluated = AnswerEvaluator.evaluateForOperator(body, current.fields(), current.answers());
    } catch (SceneException refused) {
      return Optional.empty();
    }
    Map<UUID, JsonNode> after = new HashMap<>();
    evaluated.forEach(answer -> after.put(answer.fieldId(), answer.value()));
    for (FieldDefinition field : current.fields()) {
      JsonNode before = current.answers().get(field.fieldId());
      if (before != null && (field.hidden() || AnswerEvaluator.isConsent(field))) {
        after.put(field.fieldId(), before);
      }
    }
    return Optional.of(after);
  }

  /** The body of {@link OperatorApplicationEditService#revise} for the same change. */
  public ObjectNode body(Current current, Map<UUID, JsonNode> changes) {
    ObjectNode body = json.createObjectNode();
    body.put("expectedRevision", current.revision());
    body.set("answers", answers(current, changes));
    return body;
  }

  /**
   * What turns the answers of {@code now} back into {@code before}: each answer that differs with
   * its old value, null when there was none. An operator who may not read contacts gets no phone
   * answer here either (#662).
   */
  public static Map<UUID, JsonNode> reverse(
      Map<UUID, JsonNode> before, Current now, boolean contactVisible) {
    Map<UUID, JsonNode> changes = new LinkedHashMap<>();
    for (FieldDefinition field : now.fields()) {
      JsonNode old = before.get(field.fieldId());
      if (ApplicationRevisions.sameAnswer(old, now.answers().get(field.fieldId()))) {
        continue;
      }
      boolean phone =
          ApplicationTableService.isPhone(
              field.systemKey(), field.answerType().name(), field.config());
      if (contactVisible || !phone) {
        changes.put(field.fieldId(), old);
      }
    }
    return changes;
  }

  private ArrayNode answers(Current current, Map<UUID, JsonNode> changes) {
    Map<UUID, JsonNode> next = new LinkedHashMap<>(current.answers());
    changes.forEach(
        (fieldId, value) -> {
          if (value == null) {
            next.remove(fieldId);
          } else {
            next.put(fieldId, value);
          }
        });
    ArrayNode out = json.createArrayNode();
    next.forEach(
        (fieldId, value) -> {
          ObjectNode answer = out.addObject();
          answer.put("fieldId", fieldId.toString());
          answer.set("value", value);
        });
    return out;
  }
}
