package app.scene.event.application;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.event.application.param.AnswerInsert;
import app.scene.event.application.param.ApplicationInsert;
import app.scene.event.attendancecheck.AttendanceCheckWindow;
import app.scene.event.capacity.CapacityService;
import app.scene.event.capacity.CapacityViews;
import app.scene.event.form.FieldDefinition;
import app.scene.event.form.FormFieldRow;
import app.scene.event.form.FormRepository;
import app.scene.event.form.FormRow;
import app.scene.event.form.PublicFormService;
import app.scene.event.lifecycle.EventLocation;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.participant.Digests;
import app.scene.event.participant.ParticipantGuard;
import app.scene.event.participant.ParticipantIdentity;
import app.scene.event.participant.ParticipantRepository;
import app.scene.event.participant.ParticipantSecrets;
import app.scene.event.participant.ParticipantSessionService;
import app.scene.event.participant.kakao.KakaoParticipantStore;
import app.scene.event.participant.param.ParticipantInsert;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/**
 * Public submit (DEC-078, DEC-121, DEC-130). In an event a person is the phone with the name, and
 * for Kakao the Kakao account with the name: one phone or one Kakao account can hold several people
 * (a guardian applying for each child), and the same person cannot apply twice. The person is the
 * Kakao account the apply form was opened with ({@code kakao: true} and the {@code SCENE_KAKAO}
 * ticket), or, without Kakao, the phone with the birth date ({@code birthDate}). A new person
 * stores the participant and the first revision. The same person again becomes an edit (new
 * revision), or comes back when withdrawn (DEC-084 §5). Anyone else is {@code
 * APPLICATION_ALREADY_EXISTS} with no previous answers; a wrong birth date counts as a failure for
 * the phone. Each success opens a participant session. Every submit counts toward the address limit
 * (#401). Answers are checked by {@link AnswerEvaluator} (DEC-068). No audit row.
 */
@Service
public class PublicApplicationService {

  private static final String NAME = "NAME";
  private static final String PHONE = "PHONE";
  private static final String WITHDRAWN = "WITHDRAWN";

  private final EventRepository events;
  private final FormRepository forms;
  private final ApplicationRepository applications;
  private final ApplicationRevisions revisions;
  private final ApplicationStatusChanges statuses;
  private final ParticipantRepository participants;
  private final ParticipantSessionService sessions;
  private final ParticipantSecrets secrets;
  private final KakaoParticipantStore kakao;
  private final ParticipantGuard guard;
  private final AttendanceCheckWindow checkWindow;
  private final Clock clock;
  private final JsonMapper json;
  private final ApplicationNotices notices;
  private final CapacityService capacity;

  public PublicApplicationService(
      EventRepository events,
      FormRepository forms,
      ApplicationRepository applications,
      ApplicationRevisions revisions,
      ApplicationStatusChanges statuses,
      ParticipantRepository participants,
      ParticipantSessionService sessions,
      ParticipantSecrets secrets,
      KakaoParticipantStore kakao,
      ParticipantGuard guard,
      AttendanceCheckWindow checkWindow,
      Clock clock,
      JsonMapper json,
      ApplicationNotices notices,
      CapacityService capacity) {
    this.events = events;
    this.forms = forms;
    this.applications = applications;
    this.revisions = revisions;
    this.statuses = statuses;
    this.participants = participants;
    this.sessions = sessions;
    this.secrets = secrets;
    this.kakao = kakao;
    this.guard = guard;
    this.checkWindow = checkWindow;
    this.clock = clock;
    this.json = json;
    this.notices = notices;
    this.capacity = capacity;
  }

  /**
   * The response body, the raw session token for the cookie, whether a participant is new, and
   * whether the Kakao ticket was used (its cookie is cleared).
   */
  public record Submission(
      SubmittedApplication body,
      ParticipantSessionService.Issued session,
      boolean created,
      boolean kakao) {}

  /** Who is submitting: a Kakao member number, or a birth date (DEC-121 §4·§5). */
  private record Person(String kakaoUserId, String birthDate) {}

  @Transactional
  public Submission submit(
      UUID eventId, UUID formId, JsonNode body, String kakaoTicket, String address) {
    guard.submitted(eventId, address);
    EventLocation location =
        events
            .findLocation(eventId)
            .orElseThrow(() -> new SceneException(ErrorCode.RESOURCE_NOT_FOUND));
    UUID spaceId = location.spaceId();
    // #916: a date shift moves the questions' ranges and the answers; wait for it to finish.
    forms.lockForShare(spaceId, eventId, formId);
    FormRow form =
        forms
            .find(spaceId, eventId, formId)
            .orElseThrow(() -> new SceneException(ErrorCode.FORM_NOT_FOUND));
    PublicFormService.requireOpen(location, form, clock.instant());
    List<FieldDefinition> fields = fields(spaceId, eventId, formId);
    List<AnswerEvaluator.Answer> answers = AnswerEvaluator.evaluate(withoutSignIn(body), fields);
    Person person = person(body, eventId, location.zone(), kakaoTicket);
    String name = required(answers, NAME).text();
    String phone = required(answers, PHONE).text();
    String phoneKey = ParticipantSecrets.phoneKey(phone);
    // DEC-130: a person is the phone with the name, and for Kakao the account with the name. The
    // same
    // phone or Kakao with another name is another person (a guardian applying for each child).
    Optional<ParticipantIdentity> byPhone =
        participants.findByPhoneKeyAndName(spaceId, eventId, phoneKey, name);
    if (person.kakaoUserId() != null) {
      Optional<ParticipantIdentity> byKakao =
          participants.findByKakaoUserIdAndName(spaceId, eventId, person.kakaoUserId(), name);
      if (byKakao.isPresent()) {
        // DEC-121 §4: the same Kakao person again, only with the phone they applied with.
        if (byPhone.isEmpty() || !byPhone.get().id().equals(byKakao.get().id())) {
          throw alreadyApplied(address);
        }
        return consumed(again(location, form, fields, answers, byKakao.get()), kakaoTicket);
      }
      if (byPhone.isPresent()) {
        throw alreadyApplied(address);
      }
    } else if (byPhone.isPresent()) {
      ParticipantIdentity participant = byPhone.get();
      guard.requirePhoneOpen(eventId, phoneKey);
      if (!secrets.matches(person.birthDate(), participant.birthDateHash())) {
        guard.failed(eventId, phoneKey, address);
        throw alreadyApplied(address);
      }
      guard.succeeded(eventId, phoneKey);
      return again(location, form, fields, answers, participant);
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
              person.kakaoUserId(),
              person.birthDate() == null ? null : secrets.hash(person.birthDate()),
              now,
              now));
    } catch (DuplicateKeyException exception) {
      throw alreadyApplied(address);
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
    // DEC-158: with seats, the seat count decides SUBMITTED or WAITING under the seats' row lock.
    String status = capacity.admit(spaceId, eventId, participantId);
    applications.save(
        ApplicationInsert.of(applicationId, spaceId, eventId, formId, participantId, status, now),
        rows);
    ParticipantSessionService.Issued token = sessions.open(spaceId, eventId, participantId);
    Submission created =
        new Submission(
            new SubmittedApplication(
                    applicationId, participantId, 1, false, form.completionNotice(), false)
                .withSeat(seat(spaceId, eventId, participantId, status)),
            token,
            true,
            false);
    return person.kakaoUserId() == null ? created : consumed(created, kakaoTicket);
  }

  /** Counts one "already applied" answer for the address (#1033), then builds the 409. */
  private SceneException alreadyApplied(String address) {
    guard.alreadyApplied(address);
    return new SceneException(ErrorCode.APPLICATION_ALREADY_EXISTS);
  }

  /** The Kakao ticket is used up by a successful submit. */
  private Submission consumed(Submission submission, String kakaoTicket) {
    kakao.consumeTicket(kakaoTicket);
    return new Submission(submission.body(), submission.session(), submission.created(), true);
  }

  /**
   * {@code kakao: true} reads the ticket (401 when it is missing, over, or for another event);
   * otherwise {@code birthDate} must be a real past day (400 {@code birthDate}).
   */
  private Person person(JsonNode body, UUID eventId, ZoneId zone, String kakaoTicket) {
    if (body == null || !body.isObject()) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "birthDate"));
    }
    JsonNode kakaoFlag = body.get("kakao");
    if (kakaoFlag != null && kakaoFlag.isBoolean() && kakaoFlag.asBoolean()) {
      return new Person(
          kakao
              .ticket(kakaoTicket, eventId)
              .orElseThrow(() -> new SceneException(ErrorCode.AUTHENTICATION_REQUIRED)),
          null);
    }
    JsonNode date = body.get("birthDate");
    LocalDate today = LocalDate.ofInstant(clock.instant(), zone);
    String birthDate =
        date != null && date.isString()
            ? ParticipantSecrets.birthDate(date.asString().strip(), today).orElse(null)
            : null;
    if (birthDate == null) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "birthDate"));
    }
    return new Person(null, birthDate);
  }

  /** The same person again: an edit, or coming back after a withdrawal. */
  private Submission again(
      EventLocation location,
      FormRow form,
      List<FieldDefinition> fields,
      List<AnswerEvaluator.Answer> answers,
      ParticipantIdentity participant) {
    if (participant.applicationId() == null) {
      return reapply(location, form, fields, answers, participant);
    }
    return resubmit(location, form, fields, answers, participant);
  }

  private Submission resubmit(
      EventLocation location,
      FormRow form,
      List<FieldDefinition> fields,
      List<AnswerEvaluator.Answer> answers,
      ParticipantIdentity participant) {
    UUID eventId = location.id();
    if (!checkWindow.editsOpen(location, form.acceptingEdits(), clock.instant())) {
      throw new SceneException(ErrorCode.EDITS_CLOSED);
    }
    // An edit can take the person out of a vehicle (DEC-169): the event row before the participant.
    events.getForUpdate(location.spaceId(), eventId);
    ApplicationRevisionRow current =
        revisions.lockCurrent(location.spaceId(), eventId, participant.id());
    ApplicationRevisions.Result result =
        revisions.revise(
            location.spaceId(),
            eventId,
            current,
            fields,
            answers,
            participant.name(),
            ApplicationRevisions.BY_PARTICIPANT,
            null);
    // DEC-080 §7.2: an edit through a resubmit is its own kind, in this transaction.
    notices.resubmitted(location.spaceId(), eventId, result);
    ParticipantSessionService.Issued token =
        sessions.open(location.spaceId(), eventId, participant.id());
    return new Submission(
        new SubmittedApplication(
                result.applicationId(),
                participant.id(),
                result.revision(),
                true,
                form.completionNotice(),
                false)
            .withSeat(seat(location.spaceId(), eventId, participant.id(), current.status())),
        token,
        false,
        false);
  }

  /**
   * A withdrawn participant applies again as the same person (DEC-084 §5, DEC-121 §2). Changed
   * answers become a new revision and the withdrawn row turns {@code SUPERSEDED}; the same answers
   * turn the withdrawn row back to {@code SUBMITTED}. The group does not come back. The form being
   * open is enough: this is applying, so the edit switch is not read. A participant with no
   * withdrawn row keeps the old answer {@code APPLICATION_ALREADY_EXISTS}.
   */
  private Submission reapply(
      EventLocation location,
      FormRow form,
      List<FieldDefinition> fields,
      List<AnswerEvaluator.Answer> answers,
      ParticipantIdentity participant) {
    UUID spaceId = location.spaceId();
    UUID eventId = location.id();
    ApplicationRevisionRow latest = revisions.lockLatest(spaceId, eventId, participant.id());
    if (latest == null || !WITHDRAWN.equals(latest.status())) {
      throw new SceneException(ErrorCode.APPLICATION_ALREADY_EXISTS);
    }
    // DEC-158: applying again takes a seat like a first application.
    String status = capacity.admit(spaceId, eventId, participant.id());
    ApplicationRevisions.Result result =
        revisions.revise(
            spaceId,
            eventId,
            latest,
            fields,
            answers,
            participant.name(),
            ApplicationRevisions.BY_PARTICIPANT,
            null,
            status);
    if (!result.revised()) {
      try {
        if (!statuses.setStatus(spaceId, eventId, latest.applicationId(), WITHDRAWN, status)) {
          throw new SceneException(ErrorCode.APPLICATION_ALREADY_EXISTS);
        }
      } catch (DuplicateKeyException exception) {
        throw new SceneException(ErrorCode.CONFLICT);
      }
    }
    statuses.record(
        new ApplicationStatusChanged(
            spaceId,
            eventId,
            participant.id(),
            result.applicationId(),
            ApplicationStatusChanged.RESTORED,
            ApplicationStatusChanged.BY_PARTICIPANT,
            null,
            clock.instant()),
        null,
        false);
    ParticipantSessionService.Issued token = sessions.open(spaceId, eventId, participant.id());
    return new Submission(
        new SubmittedApplication(
                result.applicationId(),
                participant.id(),
                result.revision(),
                true,
                form.completionNotice(),
                true)
            .withSeat(seat(spaceId, eventId, participant.id(), status)),
        token,
        false,
        false);
  }

  /** The person's place in line when they wait (DEC-158), else null. */
  private CapacityViews.ParticipantSeat seat(
      UUID spaceId, UUID eventId, UUID participantId, String status) {
    return CapacityService.WAITING.equals(status)
        ? capacity.seatOf(spaceId, eventId, participantId)
        : null;
  }

  private List<FieldDefinition> fields(UUID spaceId, UUID eventId, UUID formId) {
    List<FieldDefinition> fields = new ArrayList<>();
    for (FormFieldRow row : forms.findFields(spaceId, eventId, formId)) {
      fields.add(FieldDefinition.from(row, json));
    }
    return fields;
  }

  /** The body the evaluator reads: the same object without {@code kakao} and {@code birthDate}. */
  private static JsonNode withoutSignIn(JsonNode body) {
    if (body == null || !body.isObject() || !(body.has("kakao") || body.has("birthDate"))) {
      return body;
    }
    ObjectNode copy = ((ObjectNode) body).deepCopy();
    copy.remove("kakao");
    copy.remove("birthDate");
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
