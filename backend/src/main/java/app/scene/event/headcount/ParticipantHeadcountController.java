package app.scene.event.headcount;

import app.scene.event.headcount.HeadcountViews.Contact;
import app.scene.event.headcount.HeadcountViews.Headcount;
import app.scene.event.participant.ParticipantSessionCookie;
import jakarta.servlet.http.HttpServletRequest;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

/**
 * 인원 확인 of a vehicle ({@code rides/{rideId}}) or the reader's own group ({@code group}) (DEC-176,
 * api.md "인원 확인"). Participant session cookie; writes need CSRF. {@code Cache-Control: no-store}.
 */
@RestController
public class ParticipantHeadcountController {

  private static final String RIDE = "/api/v1/participant/headcounts/rides/{rideId}";
  private static final String GROUP = "/api/v1/participant/headcounts/group";

  private final ParticipantSessionCookie sessions;
  private final ParticipantHeadcountService headcounts;

  public ParticipantHeadcountController(
      ParticipantSessionCookie sessions, ParticipantHeadcountService headcounts) {
    this.sessions = sessions;
    this.headcounts = headcounts;
  }

  @GetMapping({RIDE, GROUP})
  ResponseEntity<Headcount> view(
      HttpServletRequest request, @PathVariable(required = false) UUID rideId) {
    return noStore(headcounts.view(sessions.require(request), rideId));
  }

  @PutMapping({RIDE + "/members/{participantId}", GROUP + "/members/{participantId}"})
  ResponseEntity<Headcount> mark(
      HttpServletRequest request,
      @PathVariable(required = false) UUID rideId,
      @PathVariable UUID participantId,
      @RequestBody(required = false) JsonNode body) {
    return noStore(headcounts.mark(sessions.require(request), rideId, participantId, body));
  }

  /** 다시 세기: nobody is marked any more. */
  @DeleteMapping({RIDE + "/members", GROUP + "/members"})
  ResponseEntity<Headcount> restart(
      HttpServletRequest request, @PathVariable(required = false) UUID rideId) {
    return noStore(headcounts.restart(sessions.require(request), rideId));
  }

  @GetMapping({
    RIDE + "/members/{participantId}/contact",
    GROUP + "/members/{participantId}/contact"
  })
  ResponseEntity<Contact> contact(
      HttpServletRequest request,
      @PathVariable(required = false) UUID rideId,
      @PathVariable UUID participantId) {
    return noStore(headcounts.contact(sessions.require(request), rideId, participantId));
  }

  private static <T> ResponseEntity<T> noStore(T body) {
    return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);
  }
}
