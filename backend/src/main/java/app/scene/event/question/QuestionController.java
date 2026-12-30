package app.scene.event.question;

import app.scene.identity.OperatorPrincipal;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

/**
 * Operator 질문 (DEC-157, api.md "질문"): the questions, answering one, and 자주 묻는 질문. Writes need CSRF.
 * The participant side is {@link ParticipantQuestionController}.
 */
@RestController
public class QuestionController {

  private static final String BASE = "/api/v1/operator/events/{eventId}";

  private final QuestionService questions;
  private final AnswerDrafts drafts;

  public QuestionController(QuestionService questions, AnswerDrafts drafts) {
    this.questions = questions;
    this.drafts = drafts;
  }

  @GetMapping(BASE + "/questions")
  QuestionViews.Board board(@PathVariable UUID eventId) {
    return questions.board(actor(), eventId);
  }

  @PutMapping(BASE + "/questions/{questionId}/answer")
  QuestionViews.Answered answer(
      @PathVariable UUID eventId,
      @PathVariable UUID questionId,
      @RequestBody(required = false) JsonNode body) {
    return questions.answer(actor(), eventId, questionId, body);
  }

  /** "AI로 답변 쓰기" (DEC-188). No body; nothing is saved, so no audit. */
  @PostMapping(BASE + "/questions/{questionId}/answer-draft")
  AnswerDrafts.Result draft(@PathVariable UUID eventId, @PathVariable UUID questionId) {
    return drafts.draft(actor(), eventId, questionId);
  }

  @PostMapping(BASE + "/faqs")
  QuestionViews.Faq addFaq(
      @PathVariable UUID eventId, @RequestBody(required = false) JsonNode body) {
    return questions.addFaq(actor(), eventId, body);
  }

  @PutMapping(BASE + "/faqs/{faqId}")
  QuestionViews.Faq saveFaq(
      @PathVariable UUID eventId,
      @PathVariable UUID faqId,
      @RequestBody(required = false) JsonNode body) {
    return questions.saveFaq(actor(), eventId, faqId, body);
  }

  @DeleteMapping(BASE + "/faqs/{faqId}")
  ResponseEntity<Void> deleteFaq(@PathVariable UUID eventId, @PathVariable UUID faqId) {
    questions.deleteFaq(actor(), eventId, faqId);
    return ResponseEntity.noContent().build();
  }

  private static UUID actor() {
    return OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication())
        .userId();
  }
}
