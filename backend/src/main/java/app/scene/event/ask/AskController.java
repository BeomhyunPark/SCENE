package app.scene.event.ask;

import app.scene.event.ask.AskViews.Conversation;
import app.scene.event.ask.AskViews.Turn;
import app.scene.identity.OperatorPrincipal;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

/** AI에게 묻기 (DEC-193): the operator's own conversation about one event. */
@RestController
public class AskController {

  private final AskService service;

  AskController(AskService service) {
    this.service = service;
  }

  @GetMapping("/api/v1/operator/events/{eventId}/ask")
  ResponseEntity<Conversation> read(@PathVariable UUID eventId) {
    return ResponseEntity.ok()
        .cacheControl(CacheControl.noStore())
        .body(service.read(actor(), eventId));
  }

  @PostMapping("/api/v1/operator/events/{eventId}/ask")
  Turn ask(@PathVariable UUID eventId, @RequestBody(required = false) JsonNode body) {
    return service.ask(actor(), eventId, body);
  }

  @PutMapping("/api/v1/operator/events/{eventId}/ask/{turnId}")
  ResponseEntity<Void> keep(
      @PathVariable UUID eventId,
      @PathVariable UUID turnId,
      @RequestBody(required = false) JsonNode body) {
    service.keep(actor(), eventId, turnId, body);
    return ResponseEntity.noContent().build();
  }

  @DeleteMapping("/api/v1/operator/events/{eventId}/ask")
  ResponseEntity<Void> clear(@PathVariable UUID eventId) {
    service.clear(actor(), eventId);
    return ResponseEntity.noContent().build();
  }

  private static UUID actor() {
    return OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication())
        .userId();
  }
}
