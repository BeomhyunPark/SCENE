package app.scene.event.erasure;

import app.scene.identity.OperatorPrincipal;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

/** 참가자 삭제 (#1394, DEC-155, api.md "참가자 삭제"). */
@RestController
class ParticipantErasureController {

  private final ParticipantErasure erasure;

  ParticipantErasureController(ParticipantErasure erasure) {
    this.erasure = erasure;
  }

  @PostMapping("/api/v1/operator/events/{eventId}/participants/{participantId}/delete")
  ResponseEntity<Void> delete(@PathVariable UUID eventId, @PathVariable UUID participantId) {
    UUID actor =
        OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication()).userId();
    erasure.delete(actor, eventId, participantId);
    return ResponseEntity.noContent().build();
  }
}
