package app.scene.event.question;

import static app.scene.event.question.QuestionTexts.BODY_MAX;
import static app.scene.event.question.QuestionTexts.FAQ_QUESTION_MAX;
import static app.scene.event.question.QuestionTexts.invalid;
import static app.scene.event.question.QuestionTexts.object;
import static app.scene.event.question.QuestionTexts.required;

import app.scene.common.audit.AuditActions;
import app.scene.common.audit.AuditLogRepository;
import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.permission.Permission;
import app.scene.common.permission.PermissionEvaluator;
import app.scene.event.lifecycle.EventAccessGate;
import app.scene.event.lifecycle.EventLocation;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.notice.polish.AiProperties;
import app.scene.event.notification.NotificationDraft;
import app.scene.event.notification.Notifications;
import app.scene.event.question.mapper.QuestionMapper;
import app.scene.space.EventUserPermissionRepository;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;

/**
 * Operator 질문 (DEC-157, api.md "질문"). Questions hold what a participant wrote, so reading and
 * answering need effective {@code PARTICIPANT_READ}, the key that shows the roster: OWNER and
 * MANAGER by default, STAFF only through a personal GRANT. Writes need an event that is not
 * ARCHIVED. Order: 404 → 403 → 400 → 409 state → 404 question. The server does not check that the
 * feature is on (DEC-120 §3: off only hides the menu).
 *
 * <p>The first answer to a question tells its participant ({@code QUESTION_ANSWERED}, inbox and
 * push); changing it later does not. An answer may also put the question, in the operator's words,
 * on 자주 묻는 질문: the entry the question already made is changed, otherwise a new one is made. Audit
 * details are ids only, never the text.
 */
@Service
public class QuestionService {

  /** Notification target of a participant's own question. */
  public static final String TARGET_QUESTION = "QUESTION";

  /** Notification target of the operator list; one unread row per operator counts new questions. */
  public static final String TARGET_QUESTIONS = "QUESTIONS";

  /** The day "AI로 답변 쓰기" starts in Korea, 7 days after the privacy policy told of it (DEC-188). */
  static final LocalDate DRAFTS_FROM = LocalDate.of(2027, 1, 7);

  private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");

  private final EventAccessGate gate;
  private final EventRepository events;
  private final QuestionMapper questions;
  private final EventUserPermissionRepository permissions;
  private final Notifications notifications;
  private final AuditLogRepository auditLogs;
  private final Clock clock;
  private final AiProperties ai;

  public QuestionService(
      EventAccessGate gate,
      EventRepository events,
      QuestionMapper questions,
      EventUserPermissionRepository permissions,
      Notifications notifications,
      AuditLogRepository auditLogs,
      Clock clock,
      AiProperties ai) {
    this.gate = gate;
    this.events = events;
    this.questions = questions;
    this.permissions = permissions;
    this.notifications = notifications;
    this.auditLogs = auditLogs;
    this.clock = clock;
    this.ai = ai;
  }

  @Transactional(readOnly = true)
  public QuestionViews.Board board(UUID actorId, UUID eventId) {
    UUID spaceId = open(actorId, eventId);
    boolean drafts = draftsOn();
    return new QuestionViews.Board(
        questions.findQuestions(spaceId, eventId, null).stream()
            .map(row -> QuestionViews.Question.of(row, drafts))
            .toList(),
        faqs(spaceId, eventId));
  }

  /**
   * {@code answer} is required. {@code faq}, when present and not null, is {@code {question}}: the
   * question as every participant will read it.
   */
  @Transactional
  public QuestionViews.Answered answer(UUID actorId, UUID eventId, UUID questionId, JsonNode body) {
    UUID spaceId = open(actorId, eventId);
    JsonNode object = object(body, "answer");
    String answer = required(object.get("answer"), BODY_MAX, "answer");
    String faqQuestion = null;
    JsonNode faq = object.get("faq");
    if (faq != null && !faq.isNull()) {
      if (!faq.isObject()) {
        throw invalid("faq");
      }
      faqQuestion = required(faq.get("question"), FAQ_QUESTION_MAX, "faq.question");
    }
    lockWritable(spaceId, eventId);
    QuestionRow row = questions.findQuestion(spaceId, eventId, questionId);
    if (row == null) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    Instant now = now();
    UUID faqId = row.faqId();
    FaqRow madeFaq = null;
    if (faqQuestion != null) {
      if (faqId != null && questions.findFaq(spaceId, eventId, faqId) != null) {
        questions.updateFaq(spaceId, eventId, faqId, faqQuestion, answer, actorId, now);
      } else {
        faqId = UUID.randomUUID();
        questions.insertFaq(faqId, spaceId, eventId, faqQuestion, answer, actorId, now);
      }
      madeFaq = questions.findFaq(spaceId, eventId, faqId);
      audit(spaceId, eventId, actorId, AuditActions.FAQ_SAVED, "faqId", faqId, now);
    }
    questions.answer(spaceId, eventId, questionId, answer, faqId, actorId, now);
    audit(spaceId, eventId, actorId, AuditActions.QUESTION_ANSWERED, "questionId", questionId, now);
    if (!row.answered()) {
      notifications.toParticipants(
          spaceId,
          eventId,
          List.of(row.participantId()),
          new NotificationDraft(
              "QUESTION_ANSWERED", TARGET_QUESTION, questionId, "질문에 답변이 왔어요", null, false));
    }
    return new QuestionViews.Answered(
        QuestionViews.Question.of(questions.findQuestion(spaceId, eventId, questionId), draftsOn()),
        madeFaq == null ? null : QuestionViews.Faq.of(madeFaq));
  }

  /** A new 자주 묻는 질문 entry written by an operator, from no participant's question. */
  @Transactional
  public QuestionViews.Faq addFaq(UUID actorId, UUID eventId, JsonNode body) {
    UUID spaceId = open(actorId, eventId);
    JsonNode object = object(body, "question");
    String question = required(object.get("question"), FAQ_QUESTION_MAX, "question");
    String answer = required(object.get("answer"), BODY_MAX, "answer");
    lockWritable(spaceId, eventId);
    Instant now = now();
    UUID faqId = UUID.randomUUID();
    questions.insertFaq(faqId, spaceId, eventId, question, answer, actorId, now);
    audit(spaceId, eventId, actorId, AuditActions.FAQ_SAVED, "faqId", faqId, now);
    return QuestionViews.Faq.of(questions.findFaq(spaceId, eventId, faqId));
  }

  @Transactional
  public QuestionViews.Faq saveFaq(UUID actorId, UUID eventId, UUID faqId, JsonNode body) {
    UUID spaceId = open(actorId, eventId);
    JsonNode object = object(body, "question");
    String question = required(object.get("question"), FAQ_QUESTION_MAX, "question");
    String answer = required(object.get("answer"), BODY_MAX, "answer");
    lockWritable(spaceId, eventId);
    FaqRow stored = questions.findFaq(spaceId, eventId, faqId);
    if (stored == null) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    if (stored.question().equals(question) && stored.answer().equals(answer)) {
      return QuestionViews.Faq.of(stored);
    }
    Instant now = now();
    questions.updateFaq(spaceId, eventId, faqId, question, answer, actorId, now);
    audit(spaceId, eventId, actorId, AuditActions.FAQ_SAVED, "faqId", faqId, now);
    return QuestionViews.Faq.of(questions.findFaq(spaceId, eventId, faqId));
  }

  /** Takes the entry off 자주 묻는 질문. The question it came from stays, answered. */
  @Transactional
  public void deleteFaq(UUID actorId, UUID eventId, UUID faqId) {
    UUID spaceId = open(actorId, eventId);
    lockWritable(spaceId, eventId);
    if (questions.deleteFaq(spaceId, eventId, faqId) == 0) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    audit(spaceId, eventId, actorId, AuditActions.FAQ_DELETED, "faqId", faqId, now());
  }

  List<QuestionViews.Faq> faqs(UUID spaceId, UUID eventId) {
    return questions.findFaqs(spaceId, eventId).stream().map(QuestionViews.Faq::of).toList();
  }

  private void audit(
      UUID spaceId, UUID eventId, UUID actorId, String action, String key, UUID id, Instant now) {
    auditLogs.save(spaceId, eventId, actorId, action, "{\"" + key + "\":\"" + id + "\"}", now);
  }

  /** Whether "AI로 답변 쓰기" is on: a key is set and {@link #DRAFTS_FROM} has come. */
  boolean draftsOn() {
    return ai.enabled() && !LocalDate.now(clock.withZone(SEOUL)).isBefore(DRAFTS_FROM);
  }

  /** The checks of answering, without the lock: a draft (DEC-188) writes nothing. */
  UUID openForDraft(UUID actorId, UUID eventId) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!allows(opened, actorId)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    if ("ARCHIVED".equals(opened.location().lifecycleStatus())) {
      throw new SceneException(ErrorCode.EVENT_ARCHIVED);
    }
    return opened.location().spaceId();
  }

  private UUID open(UUID actorId, UUID eventId) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!allows(opened, actorId)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    return opened.location().spaceId();
  }

  private boolean allows(EventAccessGate.Opened opened, UUID actorId) {
    if (opened.eventRole() == null) {
      return false;
    }
    Permission permission = Permission.PARTICIPANT_READ;
    EventLocation location = opened.location();
    String effect =
        permissions
            .findEffect(location.spaceId(), location.id(), actorId, permission.name())
            .orElse(null);
    return PermissionEvaluator.allows(
        permission, opened.eventRole(), opened.authorityEnded(), effect);
  }

  private void lockWritable(UUID spaceId, UUID eventId) {
    if ("ARCHIVED".equals(events.getForUpdate(spaceId, eventId).lifecycleStatus())) {
      throw new SceneException(ErrorCode.EVENT_ARCHIVED);
    }
  }

  private Instant now() {
    return clock.instant().truncatedTo(ChronoUnit.MICROS);
  }
}
