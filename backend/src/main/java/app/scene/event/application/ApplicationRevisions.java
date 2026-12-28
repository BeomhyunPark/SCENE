package app.scene.event.application;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.event.application.mapper.AnswerMapper;
import app.scene.event.application.mapper.ApplicationRevisionMapper;
import app.scene.event.application.param.AnswerInsert;
import app.scene.event.form.FieldDefinition;
import app.scene.event.participant.ParticipantRepository;
import app.scene.event.ride.RidePerson;
import app.scene.event.ride.RideService;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

/**
 * Stores an edit as a new revision (DEC-078 §4, #402). The new answers become a new {@code
 * SUBMITTED} application row with {@code revision} + 1; the previous row becomes {@code
 * SUPERSEDED}. Answers of hidden questions are carried over because the participant cannot see
 * them; an operator's revision also carries consent answers over, since an operator does not
 * consent for the participant (DEC-088 §2), and records the operator ({@code revised_by OPERATOR}).
 * The operator memo moves to the new row (DEC-075). Group assignments and check-ins hang on the
 * participant and stay; a vehicle stays unless the transport answer changed to 자차 (DEC-169), so
 * callers hold the event row lock. When nothing changed, no row is written. The current row is
 * normally {@code SUBMITTED}; a withdrawn participant who applies again revises the {@code
 * WITHDRAWN} row (DEC-084 §5), which then becomes {@code SUPERSEDED} too.
 */
@Component
public class ApplicationRevisions {

  public static final String BY_PARTICIPANT = "PARTICIPANT";
  public static final String BY_OPERATOR = "OPERATOR";

  private static final String NAME = "NAME";
  private static final String SUBMITTED = "SUBMITTED";
  private static final String WAITING = "WAITING";

  /** Leaf comparison for {@link #sameAnswer}: numbers by value, other values exactly. */
  private static final Comparator<JsonNode> SAME_VALUE =
      (a, b) -> {
        if (a.isNumber() && b.isNumber()) {
          return a.decimalValue().compareTo(b.decimalValue());
        }
        return a.equals(b) ? 0 : 1;
      };

  private final ApplicationRevisionMapper revisions;
  private final ApplicationRepository applications;
  private final AnswerMapper answers;
  private final ParticipantRepository participants;
  private final RideService rides;
  private final Clock clock;
  private final JsonMapper json;

  public ApplicationRevisions(
      ApplicationRevisionMapper revisions,
      ApplicationRepository applications,
      AnswerMapper answers,
      ParticipantRepository participants,
      RideService rides,
      Clock clock,
      JsonMapper json) {
    this.revisions = revisions;
    this.applications = applications;
    this.answers = answers;
    this.participants = participants;
    this.rides = rides;
    this.clock = clock;
    this.json = json;
  }

  /**
   * The stored result of an edit. {@code revised} is false when nothing changed. {@code
   * previousApplicationId} is the row that became {@code SUPERSEDED} (null when not revised),
   * {@code name} is the participant's name after the edit, and {@code changedLabels} are the labels
   * of the changed questions in form order, the same as {@code changes} (no values).
   */
  public record Result(
      UUID applicationId,
      UUID formId,
      int revision,
      boolean revised,
      UUID previousApplicationId,
      String name,
      List<String> changedLabels,
      List<UUID> changedFieldIds) {

    public Result {
      changedLabels = List.copyOf(changedLabels);
      changedFieldIds = List.copyOf(changedFieldIds);
    }
  }

  /**
   * Locks the participant and returns the current {@code SUBMITTED} revision, or 404. Callers that
   * revise call this first in the same transaction.
   */
  @Transactional
  public ApplicationRevisionRow lockCurrent(UUID spaceId, UUID eventId, UUID participantId) {
    revisions.lockParticipant(spaceId, eventId, participantId);
    ApplicationRevisionRow current = revisions.findCurrent(spaceId, eventId, participantId);
    if (current == null) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    return current;
  }

  /**
   * Locks the participant and returns the latest revision, whatever its status (DEC-084: a
   * withdrawn participant's latest revision is {@code WITHDRAWN}). Null when there is none.
   */
  @Transactional
  public ApplicationRevisionRow lockLatest(UUID spaceId, UUID eventId, UUID participantId) {
    revisions.lockParticipant(spaceId, eventId, participantId);
    return revisions.findLatest(spaceId, eventId, participantId);
  }

  /** The participant's latest revision, whatever its status, or null. */
  public ApplicationRevisionRow findLatest(UUID spaceId, UUID eventId, UUID participantId) {
    return revisions.findLatest(spaceId, eventId, participantId);
  }

  public ApplicationRevisionRow findCurrent(UUID spaceId, UUID eventId, UUID participantId) {
    return revisions.findCurrent(spaceId, eventId, participantId);
  }

  /** Marks a first revision as added by an operator (DEC-088 §3). */
  @Transactional
  public void markAddedBy(UUID spaceId, UUID eventId, UUID applicationId, UUID userId) {
    if (revisions.markAddedBy(spaceId, eventId, applicationId, userId) != 1) {
      throw new IllegalStateException("added application was not marked");
    }
  }

  /** Display names of the operators who stored the participant's revisions, by application id. */
  public Map<UUID, String> revisorNames(UUID spaceId, UUID eventId, UUID participantId) {
    Map<UUID, String> names = new HashMap<>();
    for (RevisorName row : revisions.listRevisorNames(spaceId, eventId, participantId)) {
      names.put(row.applicationId(), row.displayName());
    }
    return names;
  }

  public ApplicationRevisionRow find(UUID spaceId, UUID eventId, UUID applicationId) {
    return revisions.find(spaceId, eventId, applicationId);
  }

  public List<ApplicationRevisionRow> listByApplication(
      UUID spaceId, UUID eventId, UUID applicationId) {
    UUID participantId = revisions.findParticipantOf(spaceId, eventId, applicationId);
    if (participantId == null) {
      return List.of();
    }
    return revisions.listByParticipant(spaceId, eventId, participantId);
  }

  /**
   * Whether a stored answer and an evaluated one hold the same value (#520). A stored answer read
   * back from {@code jsonb} and a freshly evaluated one can hold the same number as different kinds
   * of JSON number ({@code 3} as int, as long), which {@link JsonNode#equals} tells apart; numbers
   * are compared by value. A multiple choice is a set: the same options picked in another order are
   * the same answer. Everything else is compared as before (object keys in any order, text and
   * booleans exactly).
   */
  static boolean sameAnswer(JsonNode before, JsonNode after) {
    if (before == null || after == null) {
      return before == after;
    }
    return comparable(before).equals(SAME_VALUE, comparable(after));
  }

  /**
   * Whether the edit changed the way there to 자차 (DEC-169). Someone who drives there drives back,
   * and the form does not ask them about the way back. An answer left as it was keeps the person
   * where the operator put them.
   */
  private static boolean changedToOwnCar(
      List<FieldDefinition> fields, Map<UUID, JsonNode> before, Map<UUID, JsonNode> after) {
    for (FieldDefinition field : fields) {
      if (field.hidden() || !"TRANSPORT_IN".equals(field.presetKey())) {
        continue;
      }
      JsonNode next = after.get(field.fieldId());
      return next != null
          && RidePerson.OWN_CAR.equals(next.path("optionId").asString())
          && !sameAnswer(before.get(field.fieldId()), next);
    }
    return false;
  }

  /** The answer with a multiple choice's {@code optionIds} sorted. */
  private static JsonNode comparable(JsonNode answer) {
    JsonNode ids = answer.get("optionIds");
    if (!answer.isObject() || ids == null || !ids.isArray()) {
      return answer;
    }
    List<String> sorted = new ArrayList<>();
    for (JsonNode id : ids) {
      sorted.add(id.asString());
    }
    sorted.sort(null);
    ObjectNode copy = ((ObjectNode) answer).deepCopy();
    ArrayNode array = copy.putArray("optionIds");
    sorted.forEach(array::add);
    return copy;
  }

  /** The stored answers of a revision by field id, for the evaluator of an edit (#1018). */
  public Map<UUID, JsonNode> answers(UUID spaceId, UUID eventId, UUID applicationId) {
    Map<UUID, JsonNode> stored = new HashMap<>();
    for (ApplicationAnswerRow row : applications.findAnswers(spaceId, eventId, applicationId)) {
      stored.put(row.fieldId(), json.readTree(row.value()));
    }
    return stored;
  }

  /**
   * Stores {@code evaluated} as the next revision of {@code current}. {@code fields} are the form's
   * fields in position order, hidden ones included.
   */
  @Transactional
  public Result revise(
      UUID spaceId,
      UUID eventId,
      ApplicationRevisionRow current,
      List<FieldDefinition> fields,
      List<AnswerEvaluator.Answer> evaluated,
      String currentName,
      String revisedBy,
      UUID revisedByUserId) {
    return revise(
        spaceId,
        eventId,
        current,
        fields,
        evaluated,
        currentName,
        revisedBy,
        revisedByUserId,
        WAITING.equals(current.status()) ? WAITING : SUBMITTED);
  }

  /**
   * The same, with the status of the new revision: an edit keeps a waiting person waiting
   * (DEC-158); applying again after a withdraw takes the status the seats give.
   */
  @Transactional
  public Result revise(
      UUID spaceId,
      UUID eventId,
      ApplicationRevisionRow current,
      List<FieldDefinition> fields,
      List<AnswerEvaluator.Answer> evaluated,
      String currentName,
      String revisedBy,
      UUID revisedByUserId,
      String nextStatus) {
    Map<UUID, JsonNode> before = answers(spaceId, eventId, current.applicationId());
    Map<UUID, JsonNode> after = new LinkedHashMap<>();
    for (AnswerEvaluator.Answer answer : evaluated) {
      after.put(answer.fieldId(), answer.value());
    }
    boolean byOperator = BY_OPERATOR.equals(revisedBy);
    for (FieldDefinition field : fields) {
      boolean carried = field.hidden() || (byOperator && AnswerEvaluator.isConsent(field));
      if (carried && before.containsKey(field.fieldId())) {
        after.put(field.fieldId(), before.get(field.fieldId()));
      }
    }
    ArrayNode changes = json.createArrayNode();
    List<String> labels = new ArrayList<>();
    List<UUID> fieldIds = new ArrayList<>();
    String newName = null;
    for (FieldDefinition field : fields) {
      JsonNode old = before.get(field.fieldId());
      JsonNode next = after.get(field.fieldId());
      if (sameAnswer(old, next)) {
        continue;
      }
      boolean isName = NAME.equals(field.systemKey());
      ObjectNode change = changes.addObject();
      change.put("key", isName ? NAME : "FIELD");
      change.put("fieldId", field.fieldId().toString());
      change.put("label", field.label());
      labels.add(field.label());
      fieldIds.add(field.fieldId());
      if (isName && next != null) {
        newName = next.path("text").asString();
      }
    }
    if (changes.isEmpty()) {
      return new Result(
          current.applicationId(),
          current.formId(),
          current.revision(),
          false,
          null,
          currentName,
          List.of(),
          List.of());
    }
    Instant now = clock.instant();
    if (revisions.supersede(spaceId, eventId, current.applicationId(), current.status()) != 1) {
      throw new SceneException(
          ErrorCode.CONCURRENT_MODIFICATION, Map.of("revision", current.revision()));
    }
    UUID nextId = UUID.randomUUID();
    int nextRevision = current.revision() + 1;
    revisions.insertRevision(
        nextId,
        spaceId,
        eventId,
        current.formId(),
        current.participantId(),
        nextStatus,
        nextRevision,
        current.applicationId(),
        revisedBy,
        revisedByUserId,
        json.writeValueAsString(changes),
        now);
    List<AnswerInsert> rows = new ArrayList<>();
    for (Map.Entry<UUID, JsonNode> entry : after.entrySet()) {
      rows.add(
          AnswerInsert.of(
              UUID.randomUUID(),
              spaceId,
              eventId,
              nextId,
              entry.getKey(),
              json.writeValueAsString(entry.getValue())));
    }
    for (AnswerInsert row : rows) {
      if (answers.save(row) != 1) {
        throw new IllegalStateException("answer was not stored");
      }
    }
    revisions.moveOperation(spaceId, eventId, current.applicationId(), nextId);
    if (newName != null && !newName.equals(currentName)) {
      participants.updateName(spaceId, eventId, current.participantId(), newName, now);
    }
    if (changedToOwnCar(fields, before, after)) {
      rides.removeOwnCar(spaceId, eventId, current.participantId(), revisedByUserId, now);
    }
    String name = newName != null ? newName : currentName;
    return new Result(
        nextId,
        current.formId(),
        nextRevision,
        true,
        current.applicationId(),
        name,
        labels,
        fieldIds);
  }
}
