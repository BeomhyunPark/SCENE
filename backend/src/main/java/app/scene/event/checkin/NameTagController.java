package app.scene.event.checkin;

import app.scene.identity.OperatorPrincipal;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

/**
 * Operator name-tag route (명찰 인쇄, #963, api.md "명찰"). The answer holds every participant's arrival
 * QR value, so it is {@code Cache-Control: no-store}.
 */
@RestController
public class NameTagController {

  private final NameTagService nameTags;

  public NameTagController(NameTagService nameTags) {
    this.nameTags = nameTags;
  }

  @GetMapping("/api/v1/operator/events/{eventId}/name-tags")
  ResponseEntity<NameTags> nameTags(@PathVariable UUID eventId) {
    UUID actor =
        OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication()).userId();
    return ResponseEntity.ok()
        .cacheControl(CacheControl.noStore())
        .body(nameTags.read(actor, eventId));
  }
}
