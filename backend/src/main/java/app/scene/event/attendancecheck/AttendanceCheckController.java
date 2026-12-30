package app.scene.event.attendancecheck;

import app.scene.identity.OperatorPrincipal;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

/** Operator 참석 확인 (DEC-180, api.md "참석 확인"). Writes need CSRF. */
@RestController
public class AttendanceCheckController {

  private static final String PATH = "/api/v1/operator/events/{eventId}/attendance-check";

  private final AttendanceCheckService checks;

  public AttendanceCheckController(AttendanceCheckService checks) {
    this.checks = checks;
  }

  @GetMapping(PATH)
  AttendanceCheckService.View read(@PathVariable UUID eventId) {
    return checks.read(actor(), eventId);
  }

  @PutMapping(PATH)
  AttendanceCheckService.View save(
      @PathVariable UUID eventId, @RequestBody(required = false) JsonNode body) {
    return checks.save(actor(), eventId, body);
  }

  @PostMapping(PATH + "/remind")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  void remind(@PathVariable UUID eventId) {
    checks.remind(actor(), eventId);
  }

  private static UUID actor() {
    return OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication())
        .userId();
  }
}
