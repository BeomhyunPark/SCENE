package app.scene.event.application;

import app.scene.event.participant.ParticipantSelf;
import app.scene.event.participant.ParticipantSessionCookie;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

/**
 * The participant's own application (DEC-078 §4) and their own withdraw (DEC-084 Follow-up
 * 2026-12-08). Participant session cookie only.
 */
@RestController
public class ParticipantApplicationController {

  private final ParticipantApplicationService applications;
  private final ApplicationWithdrawalService withdrawals;
  private final ParticipantSessionCookie cookies;

  public ParticipantApplicationController(
      ParticipantApplicationService applications,
      ApplicationWithdrawalService withdrawals,
      ParticipantSessionCookie cookies) {
    this.applications = applications;
    this.withdrawals = withdrawals;
    this.cookies = cookies;
  }

  @GetMapping("/api/v1/participant/application")
  ParticipantApplication read(HttpServletRequest request) {
    return applications.read(cookies.require(request));
  }

  @PutMapping("/api/v1/participant/application")
  ParticipantApplication edit(
      @RequestBody(required = false) JsonNode body, HttpServletRequest request) {
    return applications.edit(cookies.require(request), body);
  }

  /**
   * {@code 204}; every session of the participant ends, so the cookie is cleared too. A guardian
   * who withdraws another family member (DEC-130 §5) keeps the session and the cookie.
   */
  @PostMapping("/api/v1/participant/application/withdraw")
  ResponseEntity<Void> withdraw(
      @RequestBody(required = false) JsonNode body, HttpServletRequest request) {
    ParticipantSelf target = cookies.require(request);
    boolean own = target.participantId().equals(cookies.requireSession(request).participantId());
    withdrawals.withdrawOwn(target, body);
    ResponseEntity.HeadersBuilder<?> response = ResponseEntity.noContent();
    if (own) {
      response.header(HttpHeaders.SET_COOKIE, cookies.clearCookie());
    }
    return response.build();
  }
}
