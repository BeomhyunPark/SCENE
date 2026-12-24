package app.scene.event.question;

import app.scene.event.participant.ParticipantSessionCookie;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

/**
 * The participant's own questions (DEC-157, api.md "질문"). Participant session cookie; POST needs
 * CSRF. {@code Cache-Control: no-store}.
 */
@RestController
public class ParticipantQuestionController {

  private final ParticipantSessionCookie sessions;
  private final ParticipantQuestionService questions;

  public ParticipantQuestionController(
      ParticipantSessionCookie sessions, ParticipantQuestionService questions) {
    this.sessions = sessions;
    this.questions = questions;
  }

  @GetMapping("/api/v1/participant/questions")
  ResponseEntity<QuestionViews.ParticipantBoard> board(HttpServletRequest request) {
    return noStore(questions.board(sessions.require(request)));
  }

  @PostMapping("/api/v1/participant/questions")
  ResponseEntity<QuestionViews.Mine> ask(
      HttpServletRequest request, @RequestBody(required = false) JsonNode body) {
    return noStore(questions.ask(sessions.require(request), body));
  }

  private static <T> ResponseEntity<T> noStore(T body) {
    return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);
  }
}
