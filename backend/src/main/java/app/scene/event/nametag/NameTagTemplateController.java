package app.scene.event.nametag;

import app.scene.identity.OperatorPrincipal;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

/** 명찰 템플릿 (#990, api.md "명찰 템플릿"). Operator session; PUT needs CSRF. */
@RestController
public class NameTagTemplateController {

  private final NameTagTemplateService templates;

  public NameTagTemplateController(NameTagTemplateService templates) {
    this.templates = templates;
  }

  @GetMapping("/api/v1/operator/events/{eventId}/name-tag-template")
  ResponseEntity<NameTagTemplateService.Stored> read(@PathVariable UUID eventId) {
    return ResponseEntity.ok()
        .cacheControl(CacheControl.noStore())
        .body(templates.read(actor(), eventId));
  }

  @PutMapping("/api/v1/operator/events/{eventId}/name-tag-template")
  NameTagTemplateService.Stored write(
      @PathVariable UUID eventId, @RequestBody(required = false) JsonNode body) {
    return templates.write(actor(), eventId, body);
  }

  private static UUID actor() {
    return OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication())
        .userId();
  }
}
