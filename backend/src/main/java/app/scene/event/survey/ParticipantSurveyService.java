package app.scene.event.survey;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.event.application.AnswerEvaluator;
import app.scene.event.form.FieldDefinition;
import app.scene.event.form.FormFieldView;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.lifecycle.EventRow;
import app.scene.event.participant.ParticipantSelf;
import app.scene.event.survey.mapper.SurveyMapper;
import java.time.Clock;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.JsonNodeFactory;
import tools.jackson.databind.node.ObjectNode;

/**
 * Participant side of the survey (DEC-113 §4). A survey shows once it was opened (stored {@code
 * OPEN} or {@code CLOSED}) and the event is ENDED or ARCHIVED; otherwise {@code 404}. Answers are
 * accepted while it is open and the event is ENDED, and may be changed until it closes. The form's
 * evaluator checks them: hidden questions are dropped, anything else wrong is {@code 400
 * APPLICATION_VALIDATION_FAILED}. No audit: answers are the participant's own record.
 */
@Service
public class ParticipantSurveyService {

  private final EventRepository events;
  private final SurveyMapper surveys;
  private final JsonMapper json;
  private final Clock clock;

  public ParticipantSurveyService(
      EventRepository events, SurveyMapper surveys, JsonMapper json, Clock clock) {
    this.events = events;
    this.surveys = surveys;
    this.json = json;
    this.clock = clock;
  }

  @Transactional(readOnly = true)
  public ParticipantSurvey read(ParticipantSelf self) {
    Shown shown = shown(self);
    return answer(self, shown);
  }

  @Transactional
  public ParticipantSurvey respond(ParticipantSelf self, JsonNode body) {
    Shown shown = shown(self);
    if (!shown.open()) {
      throw new SceneException(ErrorCode.SURVEY_CLOSED);
    }
    List<AnswerEvaluator.Answer> answers = AnswerEvaluator.evaluate(body, shown.questions());
    ArrayNode stored = JsonNodeFactory.instance.arrayNode();
    for (AnswerEvaluator.Answer answer : answers) {
      ObjectNode item = stored.addObject();
      item.put("fieldId", answer.fieldId().toString());
      item.set("value", answer.value());
    }
    surveys.upsertResponse(
        UUID.randomUUID(),
        self.spaceId(),
        self.eventId(),
        self.participantId(),
        json.writeValueAsString(stored),
        clock.instant());
    return answer(self, shown);
  }

  private ParticipantSurvey answer(ParticipantSelf self, Shown shown) {
    List<FormFieldView> views = new ArrayList<>();
    for (FieldDefinition question : shown.questions()) {
      views.add(question.publicView());
    }
    SurveyResponseRow mine =
        surveys.findResponse(self.spaceId(), self.eventId(), self.participantId());
    ParticipantSurvey.MyResponse response =
        mine == null
            ? null
            : new ParticipantSurvey.MyResponse(
                json.readTree(mine.answers()), mine.submittedAt(), mine.updatedAt());
    return new ParticipantSurvey(shown.open(), views, response);
  }

  private Shown shown(ParticipantSelf self) {
    SurveyRow row = surveys.find(self.spaceId(), self.eventId());
    EventRow event = events.find(self.spaceId(), self.eventId()).orElse(null);
    if (row == null || SurveyService.DRAFT.equals(row.status()) || event == null) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    String status = event.lifecycleStatus();
    if (!SurveyService.ENDED.equals(status) && !SurveyService.ARCHIVED.equals(status)) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    boolean open = SurveyService.OPEN.equals(row.status()) && SurveyService.ENDED.equals(status);
    return new Shown(open, SurveyQuestions.read(json, row.questions()));
  }

  private record Shown(boolean open, List<FieldDefinition> questions) {}
}
