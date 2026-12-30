package app.scene.event.sharecard;

import app.scene.identity.OperatorPrincipal;
import jakarta.servlet.http.HttpServletRequest;
import java.time.Duration;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.support.ServletUriComponentsBuilder;
import tools.jackson.databind.JsonNode;

/**
 * 링크 미리보기와 포스터 (DEC-174). The {@code link-preview} pages are for the messengers' link readers only:
 * nginx sends them here by their user agent and everyone else gets the app ({@code
 * frontend/nginx.conf}). When one of them fails, nginx answers with the app's page and its SCENE
 * card.
 */
@RestController
public class ShareCardController {

  private static final String BASE = "/api/v1/operator/events/{eventId}/share-card";
  private static final String PREVIEW = "/api/v1/public/link-preview";
  private static final MediaType HTML = MediaType.parseMediaType("text/html;charset=UTF-8");

  private final ShareCardService cards;

  public ShareCardController(ShareCardService cards) {
    this.cards = cards;
  }

  @GetMapping(BASE)
  ShareCard read(@PathVariable UUID eventId) {
    return cards.read(actor(), eventId);
  }

  @PutMapping(BASE + "/poster")
  ShareCard put(@PathVariable UUID eventId, @RequestBody(required = false) JsonNode body) {
    return cards.put(actor(), eventId, body);
  }

  @DeleteMapping(BASE + "/poster")
  ShareCard remove(@PathVariable UUID eventId) {
    return cards.remove(actor(), eventId);
  }

  @GetMapping("/api/v1/public/posters/{posterId}/poster.jpg")
  ResponseEntity<byte[]> poster(@PathVariable UUID posterId) {
    return jpeg(cards.poster(posterId));
  }

  @GetMapping("/api/v1/public/posters/{posterId}/card.jpg")
  ResponseEntity<byte[]> card(@PathVariable UUID posterId) {
    return jpeg(cards.cardImage(posterId));
  }

  @GetMapping(PREVIEW + "/e/{code}")
  ResponseEntity<String> byCode(@PathVariable String code, HttpServletRequest request) {
    return page(cards.byCode(code, request.getRemoteAddr()));
  }

  @GetMapping({
    PREVIEW + "/apply/{eventId}/**",
    PREVIEW + "/participate/{eventId}",
    PREVIEW + "/participate/{eventId}/**"
  })
  ResponseEntity<String> byEvent(@PathVariable UUID eventId) {
    return page(cards.byEvent(eventId));
  }

  private static ResponseEntity<String> page(ShareCard card) {
    String origin = ServletUriComponentsBuilder.fromCurrentContextPath().build().toUriString();
    return ResponseEntity.ok()
        .contentType(HTML)
        .cacheControl(CacheControl.noStore())
        .body(LinkPreviewPage.html(card, origin));
  }

  /** The picture behind an id never changes; a new upload has a new id. */
  private static ResponseEntity<byte[]> jpeg(PosterImage image) {
    return ResponseEntity.ok()
        .contentType(MediaType.IMAGE_JPEG)
        .cacheControl(CacheControl.maxAge(Duration.ofDays(1)).cachePublic())
        .body(image.data());
  }

  private static UUID actor() {
    return OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication())
        .userId();
  }
}
