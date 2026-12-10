package app.scene.event.nametag.ai;

import app.scene.identity.OperatorPrincipal;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

/**
 * AI 명찰 초안 (#990, api.md "명찰 템플릿 AI"). Operator session; POSTs need CSRF. No audit: nothing is
 * saved here.
 */
@RestController
public class NameTagAiController {

  private final NameTagAi ai;

  public NameTagAiController(NameTagAi ai) {
    this.ai = ai;
  }

  record Availability(boolean available) {}

  @GetMapping("/api/v1/operator/name-tag-ai")
  ResponseEntity<Availability> availability() {
    actor();
    return ResponseEntity.ok()
        .cacheControl(CacheControl.noStore())
        .body(new Availability(ai.available()));
  }

  @PostMapping("/api/v1/operator/events/{eventId}/name-tag-template/ai/reference")
  NameTagAi.Result reference(
      @PathVariable UUID eventId, @RequestBody(required = false) JsonNode body) {
    return ai.reference(actor(), eventId, body);
  }

  @PostMapping("/api/v1/operator/events/{eventId}/name-tag-template/ai/suggest")
  NameTagAi.Result suggest(
      @PathVariable UUID eventId, @RequestBody(required = false) JsonNode body) {
    return ai.suggest(actor(), eventId, body);
  }

  private static UUID actor() {
    return OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication())
        .userId();
  }
}
