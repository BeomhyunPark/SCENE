package app.scene.event.participant;

import app.scene.identity.OperatorPrincipal;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

/** "생년월일로 들어오게 하기" (DEC-111 §8). */
@RestController
public class ParticipantSignInResetController {

  private final ParticipantSignInResetService resets;

  public ParticipantSignInResetController(ParticipantSignInResetService resets) {
    this.resets = resets;
  }

  @PutMapping("/api/v1/operator/events/{eventId}/participants/{participantId}/sign-in")
  ResponseEntity<Void> reset(
      @PathVariable UUID eventId,
      @PathVariable UUID participantId,
      @RequestBody(required = false) JsonNode body) {
    resets.reset(actor(), eventId, participantId, body);
    return ResponseEntity.noContent().build();
  }

  private static UUID actor() {
    return OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication())
        .userId();
  }
}
