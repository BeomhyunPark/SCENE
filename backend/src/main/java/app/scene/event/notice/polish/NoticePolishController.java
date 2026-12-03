package app.scene.event.notice.polish;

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
 * Notice polish (DEC-099, api.md "공지 다듬기"). Operator session; POST needs CSRF. No audit: nothing is
 * saved.
 *
 * <ul>
 *   <li>{@code GET /api/v1/operator/notice-polish}: {@code {available}}. {@code false} when the
 *       server has no key; the screen shows no button.
 *   <li>{@code POST /api/v1/operator/events/{eventId}/notice-polish}: {@code {title, body,
 *       audience}} → {@code {title, body, shareText}}.
 * </ul>
 */
@RestController
public class NoticePolishController {

  private final NoticePolish polish;

  public NoticePolishController(NoticePolish polish) {
    this.polish = polish;
  }

  record Availability(boolean available) {}

  @GetMapping("/api/v1/operator/notice-polish")
  ResponseEntity<Availability> availability() {
    actor();
    return ResponseEntity.ok()
        .cacheControl(CacheControl.noStore())
        .body(new Availability(polish.available()));
  }

  @PostMapping("/api/v1/operator/events/{eventId}/notice-polish")
  NoticePolish.Result polish(
      @PathVariable UUID eventId, @RequestBody(required = false) JsonNode body) {
    return polish.polish(actor(), eventId, body);
  }

  private static UUID actor() {
    return OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication())
        .userId();
  }
}
