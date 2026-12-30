package app.scene.event.schedule;

import app.scene.event.participant.ParticipantSessionCookie;
import app.scene.event.schedule.ScheduleChoiceViews.Offer;
import jakarta.servlet.http.HttpServletRequest;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

/**
 * 선택 특강 for participants (DEC-189, api.md "선택 특강"). Participant session cookie; PUT needs CSRF.
 * {@code Cache-Control: no-store}.
 */
@RestController
public class ParticipantScheduleChoiceController {

  private static final String BASE = "/api/v1/participant/schedule/items/{itemId}/choices";

  private final ParticipantSessionCookie sessions;
  private final ScheduleChoiceService choices;

  public ParticipantScheduleChoiceController(
      ParticipantSessionCookie sessions, ScheduleChoiceService choices) {
    this.sessions = sessions;
    this.choices = choices;
  }

  @GetMapping(BASE)
  ResponseEntity<Offer> offer(HttpServletRequest request, @PathVariable UUID itemId) {
    return noStore(choices.offer(sessions.require(request), itemId));
  }

  @PutMapping(BASE + "/mine")
  ResponseEntity<Offer> pick(
      HttpServletRequest request,
      @PathVariable UUID itemId,
      @RequestBody(required = false) JsonNode body) {
    return noStore(choices.pick(sessions.require(request), itemId, body));
  }

  private static ResponseEntity<Offer> noStore(Offer body) {
    return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);
  }
}
