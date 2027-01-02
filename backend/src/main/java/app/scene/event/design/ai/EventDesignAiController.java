package app.scene.event.design.ai;

import app.scene.event.sharecard.PosterImage;
import app.scene.identity.OperatorPrincipal;
import java.time.Duration;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

/** AI 디자인 (DEC-190, api.md "AI 디자인"). Operator session; writes need CSRF. */
@RestController
public class EventDesignAiController {

  private static final String BASE = "/api/v1/operator/events/{eventId}/design-ai/drafts";

  private final EventDesignAi designs;

  public EventDesignAiController(EventDesignAi designs) {
    this.designs = designs;
  }

  record Availability(boolean available) {}

  @GetMapping("/api/v1/operator/design-ai")
  ResponseEntity<Availability> availability() {
    actor();
    return ResponseEntity.ok()
        .cacheControl(CacheControl.noStore())
        .body(new Availability(designs.available()));
  }

  @GetMapping(BASE)
  ResponseEntity<EventDesignAi.Drafts> list(@PathVariable UUID eventId) {
    return ResponseEntity.ok()
        .cacheControl(CacheControl.noStore())
        .body(designs.list(actor(), eventId));
  }

  @PostMapping(BASE)
  EventDesignAi.Drafts start(
      @PathVariable UUID eventId, @RequestBody(required = false) JsonNode body) {
    return designs.start(actor(), eventId, body);
  }

  @PostMapping(BASE + "/{draftId}/next")
  EventDesignAi.DraftView next(
      @PathVariable UUID eventId,
      @PathVariable UUID draftId,
      @RequestBody(required = false) JsonNode body) {
    boolean wide = body != null && body.path("wide").asBoolean(false);
    return designs.next(actor(), eventId, draftId, wide);
  }

  @PostMapping(BASE + "/{draftId}/letters")
  EventDesignAi.DraftView letters(
      @PathVariable UUID eventId,
      @PathVariable UUID draftId,
      @RequestBody(required = false) JsonNode body) {
    return designs.again(actor(), eventId, draftId, body);
  }

  @PutMapping(BASE + "/{draftId}/letters")
  EventDesignAi.Drafts place(
      @PathVariable UUID eventId,
      @PathVariable UUID draftId,
      @RequestBody(required = false) JsonNode body) {
    return designs.place(actor(), eventId, draftId, body);
  }

  @PutMapping(BASE + "/{draftId}/chosen")
  EventDesignAi.Drafts choose(@PathVariable UUID eventId, @PathVariable UUID draftId) {
    return designs.choose(actor(), eventId, draftId);
  }

  @GetMapping(BASE + "/{draftId}/portrait.jpg")
  ResponseEntity<byte[]> portrait(@PathVariable UUID eventId, @PathVariable UUID draftId) {
    return jpeg(designs.picture(actor(), eventId, draftId, DesignPainter.Shape.PORTRAIT));
  }

  @GetMapping(BASE + "/{draftId}/landscape.jpg")
  ResponseEntity<byte[]> landscape(@PathVariable UUID eventId, @PathVariable UUID draftId) {
    return jpeg(designs.picture(actor(), eventId, draftId, DesignPainter.Shape.LANDSCAPE));
  }

  @GetMapping(BASE + "/{draftId}/banner.jpg")
  ResponseEntity<byte[]> banner(@PathVariable UUID eventId, @PathVariable UUID draftId) {
    return jpeg(designs.picture(actor(), eventId, draftId, DesignPainter.Shape.BANNER));
  }

  @GetMapping(BASE + "/{draftId}/sign.jpg")
  ResponseEntity<byte[]> sign(@PathVariable UUID eventId, @PathVariable UUID draftId) {
    return jpeg(designs.picture(actor(), eventId, draftId, DesignPainter.Shape.SIGN));
  }

  @GetMapping(BASE + "/{draftId}/cover.jpg")
  ResponseEntity<byte[]> cover(@PathVariable UUID eventId, @PathVariable UUID draftId) {
    return jpeg(designs.picture(actor(), eventId, draftId, DesignPainter.Shape.COVER));
  }

  /** A draft's picture never changes: another picture is another draft. */
  private static ResponseEntity<byte[]> jpeg(PosterImage picture) {
    return ResponseEntity.ok()
        .contentType(MediaType.IMAGE_JPEG)
        .cacheControl(CacheControl.maxAge(Duration.ofDays(1)).cachePrivate())
        .body(picture.data());
  }

  private static UUID actor() {
    return OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication())
        .userId();
  }
}
