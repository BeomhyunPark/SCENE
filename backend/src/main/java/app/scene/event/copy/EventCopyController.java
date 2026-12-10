package app.scene.event.copy;

import app.scene.event.EventDetail;
import app.scene.identity.OperatorPrincipal;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

/** A new event from a past event's settings (#965, DEC-115). 201 with the new event's detail. */
@RestController
public class EventCopyController {

  private final EventCopyService copies;

  public EventCopyController(EventCopyService copies) {
    this.copies = copies;
  }

  @PostMapping("/api/v1/operator/events/{eventId}/copies")
  ResponseEntity<EventDetail> copy(
      @PathVariable UUID eventId, @RequestBody(required = false) JsonNode body) {
    UUID actorId =
        OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication()).userId();
    return ResponseEntity.status(HttpStatus.CREATED).body(copies.copy(actorId, eventId, body));
  }
}
