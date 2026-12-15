package app.scene.event.checkin;

import app.scene.event.participant.ParticipantSessionCookie;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Participant check-in QR (#283) and the family QR (DEC-135). Needs the participant session cookie;
 * no CSRF on GET. The family QR is the session's own and does not read {@code participantId}.
 */
@RestController
public class ParticipantCheckInController {

  private final ParticipantSessionCookie sessions;
  private final ParticipantCheckInService checkIns;
  private final FamilyCheckIns families;

  public ParticipantCheckInController(
      ParticipantSessionCookie sessions,
      ParticipantCheckInService checkIns,
      FamilyCheckIns families) {
    this.sessions = sessions;
    this.checkIns = checkIns;
    this.families = families;
  }

  @GetMapping("/api/v1/participant/check-in")
  ParticipantCheckIn current(HttpServletRequest request) {
    return checkIns.current(sessions.require(request));
  }

  @GetMapping("/api/v1/participant/check-in/family")
  ParticipantFamilyCheckIn family(HttpServletRequest request) {
    return families.current(sessions.requireSession(request));
  }
}
