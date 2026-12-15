package app.scene.event.fee;

import app.scene.event.participant.ParticipantSessionCookie;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Participant's own fee (DEC-132, api.md "회비"). Needs the participant session cookie; no CSRF on
 * GET. {@code Cache-Control: no-store}.
 */
@RestController
public class ParticipantFeeController {

  private final ParticipantSessionCookie sessions;
  private final ParticipantFeeService fees;

  public ParticipantFeeController(ParticipantSessionCookie sessions, ParticipantFeeService fees) {
    this.sessions = sessions;
    this.fees = fees;
  }

  @GetMapping("/api/v1/participant/fee")
  ResponseEntity<ParticipantFee> current(HttpServletRequest request) {
    ParticipantFee body = fees.current(sessions.require(request));
    return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);
  }
}
