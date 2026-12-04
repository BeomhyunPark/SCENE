package app.scene.event.retrospective.draft;

import app.scene.identity.OperatorPrincipal;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Retrospective draft (DEC-100, api.md "회고 초안"). Operator session; POST needs CSRF. No audit:
 * nothing is saved.
 *
 * <ul>
 *   <li>{@code GET /api/v1/operator/retrospective-draft}: {@code {available}}. {@code false} when
 *       the server has no key; the screen shows no button.
 *   <li>{@code POST /api/v1/operator/events/{eventId}/retrospective-draft}: no body → {@code
 *       {text}}.
 * </ul>
 */
@RestController
public class RetrospectiveDraftController {

  private final RetrospectiveDraft draft;

  public RetrospectiveDraftController(RetrospectiveDraft draft) {
    this.draft = draft;
  }

  record Availability(boolean available) {}

  @GetMapping("/api/v1/operator/retrospective-draft")
  ResponseEntity<Availability> availability() {
    actor();
    return ResponseEntity.ok()
        .cacheControl(CacheControl.noStore())
        .body(new Availability(draft.available()));
  }

  @PostMapping("/api/v1/operator/events/{eventId}/retrospective-draft")
  RetrospectiveDraft.Result draft(@PathVariable UUID eventId) {
    return draft.draft(actor(), eventId);
  }

  private static UUID actor() {
    return OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication())
        .userId();
  }
}
