package app.scene.event.application;

import app.scene.common.audit.AuditActions;
import app.scene.common.audit.AuditLogRepository;
import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.permission.Permission;
import app.scene.common.permission.PermissionEvaluator;
import app.scene.event.application.param.AnswerInsert;
import app.scene.event.application.param.ApplicationInsert;
import app.scene.event.form.FieldDefinition;
import app.scene.event.form.FieldRules;
import app.scene.event.form.FormFieldRow;
import app.scene.event.form.FormRepository;
import app.scene.event.lifecycle.EventAccessGate;
import app.scene.event.lifecycle.EventLocation;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.lifecycle.EventRow;
import app.scene.event.lifecycle.EventWriteGuard;
import app.scene.event.participant.Digests;
import app.scene.event.participant.ParticipantIdentity;
import app.scene.event.participant.ParticipantProperties;
import app.scene.event.participant.ParticipantRepository;
import app.scene.event.participant.ParticipantSecrets;
import app.scene.event.participant.param.ParticipantInsert;
import app.scene.space.EventUserPermissionRepository;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

/**
 * An operator edits a participant's application and adds a participant (DEC-088, A12 #462, #339).
 * Both need effective {@code PARTICIPANT_WRITE} and store A4's revision shape with {@code
 * revised_by OPERATOR} and the operator's user id, so every reader of {@code SUBMITTED} rows
 * (summary, group board, CSV, applicant table, meal counts, arrival roster, room board, leader
 * view) follows. Answers go through {@link AnswerEvaluator#evaluateForOperator}: the form and edit
 * switches are not read, only the name and phone are required, and consent and hidden answers are
 * carried over. Locks are taken event row first, then the participant, like withdraw and restore.
 * Audit and notifications are in the same transaction; answer values, names, phones and the
 * temporary number are not in them. An edit by an operator without effective {@code
 * PARTICIPANT_CONTACT_READ} keeps every phone answer as stored, whatever the body sends (#662): the
 * operator never saw the number, so they cannot replace it, while the other answers still change.
 */
@Service
public class OperatorApplicationEditService {

  private static final String NAME = "NAME";
  private static final String PHONE = "PHONE";
  private static final String SUBMITTED = "SUBMITTED";
  private static final String WITHDRAWN = "WITHDRAWN";

  private final EventAccessGate gate;
  private final EventRepository events;
  private final FormRepository forms;
  private final ApplicationRepository applications;
  private final ApplicationRevisions revisions;
  private final ParticipantRepository participants;
  private final ParticipantSecrets secrets;
  private final ParticipantProperties properties;
  private final EventUserPermissionRepository permissions;
  private final AuditLogRepository auditLogs;
  private final ApplicationNotices notices;
  private final Clock clock;
  private final JsonMapper json;

  public OperatorApplicationEditService(
      EventAccessGate gate,
      EventRepository events,
      FormRepository forms,
      ApplicationRepository applications,
      ApplicationRevisions revisions,
      ParticipantRepository participants,
      ParticipantSecrets secrets,
      ParticipantProperties properties,
      EventUserPermissionRepository permissions,
      AuditLogRepository auditLogs,
      ApplicationNotices notices,
      Clock clock,
      JsonMapper json) {
    this.gate = gate;
    this.events = events;
    this.forms = forms;
    this.applications = applications;
    this.revisions = revisions;
    this.participants = participants;
    this.secrets = secrets;
    this.properties = properties;
    this.permissions = permissions;
    this.auditLogs = auditLogs;
    this.notices = notices;
    this.clock = clock;
    this.json = json;
  }

  /** The edit's answer: {@code revised} is false when nothing changed and no revision was made. */
  public record Revised(UUID applicationId, UUID participantId, int revision, boolean revised) {}

  /** A participant an operator added (DEC-088 §3, DEC-121 §8). */
  public record Added(UUID applicationId, UUID participantId, int revision) {}

  /**
   * {@code PUT …/applications/{applicationId}/answers}. Order: 404 → 403 → 400 {@code
   * expectedRevision} → 409 event → 409 application → 400 answers → 409 phone.
   */
  @Transactional
  public Revised revise(UUID actorId, UUID eventId, UUID applicationId, JsonNode body) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    UUID spaceId = opened.location().spaceId();
    ApplicationRevisionRow target = revisions.find(spaceId, eventId, applicationId);
    if (target == null) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    if (!allows(opened, actorId, Permission.PARTICIPANT_WRITE)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    int expected = expectedRevision(body);
    boolean contactVisible = allows(opened, actorId, Permission.PARTICIPANT_CONTACT_READ);
    EventRow event = events.getForUpdate(spaceId, eventId);
    EventWriteGuard.requireDataOpen(event.lifecycleStatus());
    UUID participantId = target.participantId();
    ApplicationRevisionRow latest = revisions.lockLatest(spaceId, eventId, participantId);
    if (WITHDRAWN.equals(latest.status())) {
      throw new SceneException(
          ErrorCode.INVALID_STATE_TRANSITION, Map.of("applicationStatus", WITHDRAWN));
    }
    if (!SUBMITTED.equals(latest.status())
        || !latest.applicationId().equals(applicationId)
        || latest.revision() != expected) {
      throw stale(latest);
    }
    List<FieldDefinition> fields = fields(spaceId, eventId, latest.formId());
    JsonNode submitted = answersOnly(body);
    if (!contactVisible) {
      submitted = keepContacts(submitted, fields, spaceId, eventId, applicationId);
    }
    List<AnswerEvaluator.Answer> answers =
        AnswerEvaluator.evaluateForOperator(
            submitted, fields, revisions.answers(spaceId, eventId, latest.applicationId()));
    ParticipantIdentity participant =
        participants
            .findById(spaceId, eventId, participantId)
            .orElseThrow(() -> new SceneException(ErrorCode.RESOURCE_NOT_FOUND));
    String phone = required(answers, PHONE).text();
    String name = required(answers, NAME).text();
    Instant now = clock.instant();
    boolean phoneChanged =
        !ParticipantSecrets.digits(phone).equals(ParticipantSecrets.digits(participant.phone()));
    // DEC-130: the person after the edit (phone with name) must not be someone else of the event.
    // The same phone with another name is another person and is fine (siblings).
    if (phoneChanged || !ParticipantSecrets.sameName(name, participant.name())) {
      Optional<ParticipantIdentity> other =
          participants.findByPhoneKeyAndName(
              spaceId, eventId, ParticipantSecrets.phoneKey(phone), name);
      if (other.isPresent() && !other.get().id().equals(participantId)) {
        throw new SceneException(ErrorCode.APPLICATION_ALREADY_EXISTS);
      }
    }
    ApplicationRevisions.Result result =
        revisions.revise(
            spaceId,
            eventId,
            latest,
            fields,
            answers,
            participant.name(),
            ApplicationRevisions.BY_OPERATOR,
            actorId);
    if (!result.revised()) {
      return new Revised(latest.applicationId(), participantId, latest.revision(), false);
    }
    if (phoneChanged) {
      try {
        participants.updatePhone(spaceId, eventId, participantId, phone, now);
      } catch (DuplicateKeyException exception) {
        throw new SceneException(ErrorCode.APPLICATION_ALREADY_EXISTS);
      }
    }
    List<String> fieldIds = new ArrayList<>();
    for (UUID id : result.changedFieldIds()) {
      fieldIds.add("\"" + id + "\"");
    }
    auditLogs.save(
        spaceId,
        eventId,
        actorId,
        AuditActions.APPLICATION_REVISED_BY_OPERATOR,
        "{\"applicationId\":\""
            + result.applicationId()
            + "\",\"previousApplicationId\":\""
            + result.previousApplicationId()
            + "\",\"participantId\":\""
            + participantId
            + "\",\"revision\":"
            + result.revision()
            + ",\"fieldIds\":["
            + String.join(",", fieldIds)
            + "]}",
        now);
    notices.operatorRevised(spaceId, eventId, participantId, result, actorId);
    return new Revised(result.applicationId(), participantId, result.revision(), true);
  }

  /**
   * {@code POST …/applications}. Order: 404 event → 403 → 400 {@code formId} → 404 form → 409 event
   * → 400 answers → 409 phone.
   */
  @Transactional
  public Added add(UUID actorId, UUID eventId, JsonNode body) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!allows(opened, actorId, Permission.PARTICIPANT_WRITE)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    UUID spaceId = opened.location().spaceId();
    UUID formId = formId(body);
    if (forms.find(spaceId, eventId, formId).isEmpty()) {
      throw new SceneException(ErrorCode.FORM_NOT_FOUND);
    }
    EventRow event = events.getForUpdate(spaceId, eventId);
    switch (event.lifecycleStatus()) {
      case "DRAFT", "ACTIVE" -> {}
      case "ENDED" -> throw new SceneException(ErrorCode.EVENT_ENDED);
      case "ARCHIVED" -> throw new SceneException(ErrorCode.EVENT_ARCHIVED);
      default ->
          throw new SceneException(
              ErrorCode.INVALID_STATE_TRANSITION, Map.of("eventStatus", event.lifecycleStatus()));
    }
    List<FieldDefinition> fields = fields(spaceId, eventId, formId);
    ObjectNode answerBody = (ObjectNode) answersOnly(body);
    JsonNode birthDateNode = answerBody.remove("birthDate");
    List<AnswerEvaluator.Answer> answers = AnswerEvaluator.evaluateForOperator(answerBody, fields);
    String birthDateHash = birthDateHash(birthDateNode);
    String name = required(answers, NAME).text();
    String phone = required(answers, PHONE).text();
    String phoneKey = ParticipantSecrets.phoneKey(phone);
    // DEC-130: the same phone with the same name is the person already there; another name is a new
    // person (a guardian's phone for each child).
    Optional<ParticipantIdentity> existing =
        participants.findByPhoneKeyAndName(spaceId, eventId, phoneKey, name);
    if (existing.isPresent()) {
      throw alreadyExists(spaceId, eventId, existing.get().id());
    }
    Instant now = clock.instant();
    UUID participantId = UUID.randomUUID();
    UUID applicationId = UUID.randomUUID();
    String digits = ParticipantSecrets.digits(phone);
    try {
      participants.save(
          ParticipantInsert.of(
              participantId,
              spaceId,
              eventId,
              name,
              phone,
              Digests.sha256Hex(phone),
              digits.substring(digits.length() - 4),
              phoneKey,
              null,
              birthDateHash,
              now,
              now));
    } catch (DuplicateKeyException exception) {
      throw new SceneException(ErrorCode.APPLICATION_ALREADY_EXISTS);
    }
    List<AnswerInsert> rows = new ArrayList<>();
    for (AnswerEvaluator.Answer answer : answers) {
      rows.add(
          AnswerInsert.of(
              UUID.randomUUID(),
              spaceId,
              eventId,
              applicationId,
              answer.fieldId(),
              json.writeValueAsString(answer.value())));
    }
    applications.save(
        ApplicationInsert.of(
            applicationId, spaceId, eventId, formId, participantId, SUBMITTED, now),
        rows);
    revisions.markAddedBy(spaceId, eventId, applicationId, actorId);
    auditLogs.save(
        spaceId,
        eventId,
        actorId,
        AuditActions.PARTICIPANT_ADDED,
        "{\"participantId\":\"" + participantId + "\",\"applicationId\":\"" + applicationId + "\"}",
        now);
    notices.operatorAdded(spaceId, eventId, applicationId, name, actorId);
    return new Added(applicationId, participantId, 1);
  }

  private boolean allows(EventAccessGate.Opened opened, UUID actorId, Permission permission) {
    if (opened.eventRole() == null) {
      return false;
    }
    EventLocation location = opened.location();
    String effect =
        permissions
            .findEffect(location.spaceId(), location.id(), actorId, permission.name())
            .orElse(null);
    return PermissionEvaluator.allows(
        permission, opened.eventRole(), opened.authorityEnded(), effect);
  }

  /**
   * The body with every phone answer replaced by the stored one (#662): sent phone answers are
   * dropped, stored ones are put back. A malformed body is left for the evaluator to refuse.
   */
  private JsonNode keepContacts(
      JsonNode body, List<FieldDefinition> fields, UUID spaceId, UUID eventId, UUID applicationId) {
    JsonNode sent = body.get("answers");
    if (sent == null || !sent.isArray()) {
      return body;
    }
    List<String> contactIds = new ArrayList<>();
    for (FieldDefinition field : fields) {
      if (ApplicationTableService.isPhone(
          field.systemKey(), field.answerType().name(), field.config())) {
        contactIds.add(field.fieldId().toString());
      }
    }
    ObjectNode copy = ((ObjectNode) body).deepCopy();
    ArrayNode answers = copy.putArray("answers");
    for (JsonNode answer : sent) {
      JsonNode fieldId = answer == null ? null : answer.get("fieldId");
      if (fieldId != null && fieldId.isString() && contactIds.contains(fieldId.asString())) {
        continue;
      }
      answers.add(answer);
    }
    for (ApplicationAnswerRow stored : applications.findAnswers(spaceId, eventId, applicationId)) {
      if (contactIds.contains(stored.fieldId().toString())) {
        ObjectNode kept = answers.addObject();
        kept.put("fieldId", stored.fieldId().toString());
        kept.set("value", json.readTree(stored.value()));
      }
    }
    return copy;
  }

  /** The phone and name already belong to a participant: point at their latest application. */
  private SceneException alreadyExists(UUID spaceId, UUID eventId, UUID participantId) {
    ApplicationRevisionRow latest = revisions.findLatest(spaceId, eventId, participantId);
    if (latest == null) {
      return new SceneException(ErrorCode.APPLICATION_ALREADY_EXISTS);
    }
    Map<String, Object> details = new LinkedHashMap<>();
    details.put("applicationId", latest.applicationId().toString());
    details.put("status", latest.status());
    return new SceneException(ErrorCode.APPLICATION_ALREADY_EXISTS, details);
  }

  private static SceneException stale(ApplicationRevisionRow latest) {
    Map<String, Object> details = new LinkedHashMap<>();
    details.put("applicationId", latest.applicationId().toString());
    details.put("status", latest.status());
    details.put("revision", latest.revision());
    return new SceneException(ErrorCode.CONCURRENT_MODIFICATION, details);
  }

  private List<FieldDefinition> fields(UUID spaceId, UUID eventId, UUID formId) {
    List<FieldDefinition> fields = new ArrayList<>();
    for (FormFieldRow row : forms.findFields(spaceId, eventId, formId)) {
      fields.add(FieldDefinition.from(row, json));
    }
    return fields;
  }

  private static int expectedRevision(JsonNode body) {
    JsonNode node = body == null || !body.isObject() ? null : body.get("expectedRevision");
    if (node == null || !node.isIntegralNumber() || !node.canConvertToInt() || node.asInt() < 1) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "expectedRevision"));
    }
    return node.asInt();
  }

  private static UUID formId(JsonNode body) {
    JsonNode node = body == null || !body.isObject() ? null : body.get("formId");
    UUID id = node != null && node.isString() ? FieldRules.uuid(node.asString()) : null;
    if (id == null) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "formId"));
    }
    return id;
  }

  /**
   * The optional birth date of an added participant (DEC-121 §8): absent, null or empty is none;
   * anything else must be a real past day ({@code 400 birthDate}). Only its hash is kept.
   */
  private String birthDateHash(JsonNode node) {
    if (node == null || node.isNull() || (node.isString() && node.asString().isBlank())) {
      return null;
    }
    LocalDate today = LocalDate.ofInstant(clock.instant(), ZoneId.of(properties.zone()));
    String date =
        node.isString()
            ? ParticipantSecrets.birthDate(node.asString().strip(), today).orElse(null)
            : null;
    if (date == null) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "birthDate"));
    }
    return secrets.hash(date);
  }

  /** The body the evaluator reads: the same object without the routing keys. */
  private static JsonNode answersOnly(JsonNode body) {
    ObjectNode copy = ((ObjectNode) body).deepCopy();
    copy.remove("expectedRevision");
    copy.remove("formId");
    return copy;
  }

  private static AnswerEvaluator.Answer required(
      List<AnswerEvaluator.Answer> answers, String systemKey) {
    for (AnswerEvaluator.Answer answer : answers) {
      if (systemKey.equals(answer.systemKey())) {
        return answer;
      }
    }
    throw new SceneException(ErrorCode.APPLICATION_VALIDATION_FAILED);
  }
}
