package app.scene.event.schedule.paste;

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
 * 일정표 붙여넣기 (DEC-100, api.md "일정표 붙여넣기"). Operator session; POST needs CSRF. No audit: nothing is
 * saved here.
 *
 * <ul>
 *   <li>{@code GET /api/v1/operator/schedule-paste}: {@code {available}}. {@code false} when the
 *       server has no key; the screen shows no button.
 *   <li>{@code POST /api/v1/operator/events/{eventId}/schedule-paste}: {@code {text}} → {@code
 *       {items}}.
 * </ul>
 */
@RestController
public class SchedulePasteController {

  private final SchedulePaste paste;

  public SchedulePasteController(SchedulePaste paste) {
    this.paste = paste;
  }

  record Availability(boolean available) {}

  @GetMapping("/api/v1/operator/schedule-paste")
  ResponseEntity<Availability> availability() {
    actor();
    return ResponseEntity.ok()
        .cacheControl(CacheControl.noStore())
        .body(new Availability(paste.available()));
  }

  @PostMapping("/api/v1/operator/events/{eventId}/schedule-paste")
  SchedulePaste.Result read(
      @PathVariable UUID eventId, @RequestBody(required = false) JsonNode body) {
    return paste.read(actor(), eventId, body);
  }

  private static UUID actor() {
    return OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication())
        .userId();
  }
}
