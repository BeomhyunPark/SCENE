package app.scene.event.survey;

import app.scene.event.participant.ParticipantSessionCookie;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

/** The participant's survey and their own answers (DEC-116 §4). Participant session cookie. */
@RestController
public class ParticipantSurveyController {

  private final ParticipantSessionCookie sessions;
  private final ParticipantSurveyService surveys;

  public ParticipantSurveyController(
      ParticipantSessionCookie sessions, ParticipantSurveyService surveys) {
    this.sessions = sessions;
    this.surveys = surveys;
  }

  @GetMapping("/api/v1/participant/survey")
  ResponseEntity<ParticipantSurvey> read(HttpServletRequest request) {
    return noStore(surveys.read(sessions.require(request)));
  }

  @PutMapping("/api/v1/participant/survey/response")
  ResponseEntity<ParticipantSurvey> respond(
      HttpServletRequest request, @RequestBody JsonNode body) {
    return noStore(surveys.respond(sessions.require(request), body));
  }

  private static <T> ResponseEntity<T> noStore(T body) {
    return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);
  }
}
