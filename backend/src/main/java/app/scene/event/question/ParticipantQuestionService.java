package app.scene.event.question;

import static app.scene.event.question.QuestionTexts.BODY_MAX;
import static app.scene.event.question.QuestionTexts.invalid;
import static app.scene.event.question.QuestionTexts.object;
import static app.scene.event.question.QuestionTexts.required;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.permission.Permission;
import app.scene.event.audience.ParticipantAudience;
import app.scene.event.feature.EventFeature;
import app.scene.event.feature.EventFeatureRepository;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.notification.NotificationDraft;
import app.scene.event.notification.Notifications;
import app.scene.event.notification.OperatorRecipients;
import app.scene.event.participant.ParticipantSelf;
import app.scene.event.question.mapper.QuestionMapper;
import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;

/**
 * The signed-in participant's own questions and 자주 묻는 질문 (DEC-157, api.md "질문"). Only the session's
 * event and participant. While the feature is off the area is {@code 404}, so a hidden feature
 * shows nothing even when called directly. Asking needs a participant whose application is still
 * SUBMITTED and an event that is not ARCHIVED. No audit: the row is the record.
 *
 * <p>A new question tells the operators who may read it ({@code PARTICIPANT_READ}). Their unread
 * {@code QUESTION_ASKED} row points at the list, not the question, so new questions merge into one
 * row with a count, and it carries no text: what the participant wrote stays on the list screen.
 */
@Service
public class ParticipantQuestionService {

  /** Unanswered questions one person may have at once. */
  public static final int OPEN_MAX = 20;

  private final QuestionMapper questions;
  private final QuestionService operatorSide;
  private final EventFeatureRepository features;
  private final ParticipantAudience audience;
  private final EventRepository events;
  private final OperatorRecipients recipients;
  private final Notifications notifications;
  private final Clock clock;

  public ParticipantQuestionService(
      QuestionMapper questions,
      QuestionService operatorSide,
      EventFeatureRepository features,
      ParticipantAudience audience,
      EventRepository events,
      OperatorRecipients recipients,
      Notifications notifications,
      Clock clock) {
    this.questions = questions;
    this.operatorSide = operatorSide;
    this.features = features;
    this.audience = audience;
    this.events = events;
    this.recipients = recipients;
    this.notifications = notifications;
    this.clock = clock;
  }

  @Transactional(readOnly = true)
  public QuestionViews.ParticipantBoard board(ParticipantSelf self) {
    requireOn(self);
    return new QuestionViews.ParticipantBoard(
        questions.findQuestions(self.spaceId(), self.eventId(), self.participantId()).stream()
            .map(QuestionViews.Mine::of)
            .toList(),
        operatorSide.faqs(self.spaceId(), self.eventId()));
  }

  @Transactional
  public QuestionViews.Mine ask(ParticipantSelf self, JsonNode body) {
    requireOn(self);
    String text = required(object(body, "body").get("body"), BODY_MAX, "body");
    if (!audience.viewer(self).active()) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    if ("ARCHIVED".equals(events.getForUpdate(self.spaceId(), self.eventId()).lifecycleStatus())) {
      throw new SceneException(ErrorCode.EVENT_ARCHIVED);
    }
    if (questions.countUnanswered(self.spaceId(), self.eventId(), self.participantId())
        >= OPEN_MAX) {
      throw invalid("body");
    }
    UUID id = UUID.randomUUID();
    Instant now = clock.instant().truncatedTo(ChronoUnit.MICROS);
    questions.insertQuestion(id, self.spaceId(), self.eventId(), self.participantId(), text, now);
    notifications.toOperators(
        self.spaceId(),
        self.eventId(),
        recipients.withPermission(
            self.spaceId(), self.eventId(), Permission.PARTICIPANT_READ, null),
        new NotificationDraft(
            "QUESTION_ASKED", QuestionService.TARGET_QUESTIONS, null, "새 질문이 왔어요", null, false));
    return QuestionViews.Mine.of(questions.findQuestion(self.spaceId(), self.eventId(), id));
  }

  private void requireOn(ParticipantSelf self) {
    if (!features.find(self.spaceId(), self.eventId()).contains(EventFeature.QUESTIONS)) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
  }
}
