package app.scene.event.attendancecheck;

import app.scene.event.participant.ParticipantSessionCookie;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

/**
 * The participant's own 참석 확인 (DEC-180, api.md "참석 확인"). Participant session cookie; PUT needs
 * CSRF. {@code Cache-Control: no-store}.
 */
@RestController
public class ParticipantAttendanceCheckController {

  private static final String PATH = "/api/v1/participant/attendance-check";

  private final ParticipantSessionCookie sessions;
  private final AttendanceCheckService checks;

  public ParticipantAttendanceCheckController(
      ParticipantSessionCookie sessions, AttendanceCheckService checks) {
    this.sessions = sessions;
    this.checks = checks;
  }

  @GetMapping(PATH)
  ResponseEntity<AttendanceCheckService.Own> own(HttpServletRequest request) {
    return noStore(checks.own(sessions.require(request)));
  }

  @PutMapping(PATH)
  ResponseEntity<AttendanceCheckService.Own> answer(
      HttpServletRequest request, @RequestBody(required = false) JsonNode body) {
    return noStore(checks.answer(sessions.require(request), body));
  }

  private static <T> ResponseEntity<T> noStore(T body) {
    return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);
  }
}
