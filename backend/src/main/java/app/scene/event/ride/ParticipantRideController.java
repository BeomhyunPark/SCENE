package app.scene.event.ride;

import app.scene.event.participant.ParticipantSessionCookie;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Participant's own vehicle (#961, api.md "차량"). Needs the participant session cookie; no CSRF on
 * GET. {@code Cache-Control: no-store}.
 */
@RestController
public class ParticipantRideController {

  private final ParticipantSessionCookie sessions;
  private final ParticipantRideService rides;

  public ParticipantRideController(
      ParticipantSessionCookie sessions, ParticipantRideService rides) {
    this.sessions = sessions;
    this.rides = rides;
  }

  @GetMapping("/api/v1/participant/rides")
  ResponseEntity<ParticipantRides> current(HttpServletRequest request) {
    ParticipantRides body = rides.current(sessions.require(request));
    return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);
  }
}
