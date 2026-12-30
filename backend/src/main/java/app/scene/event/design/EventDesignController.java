package app.scene.event.design;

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

/** 행사 디자인 저장 (DEC-186, api.md "행사 디자인 저장"). Operator session; PUT needs CSRF. */
@RestController
public class EventDesignController {

  private static final String PATH = "/api/v1/operator/events/{eventId}/designs/{kind}";

  private final EventDesignService designs;

  public EventDesignController(EventDesignService designs) {
    this.designs = designs;
  }

  @GetMapping(PATH)
  ResponseEntity<EventDesignService.Stored> read(
      @PathVariable UUID eventId, @PathVariable String kind) {
    return ResponseEntity.ok()
        .cacheControl(CacheControl.noStore())
        .body(designs.read(actor(), eventId, kind));
  }

  @PutMapping(PATH)
  EventDesignService.Stored save(
      @PathVariable UUID eventId,
      @PathVariable String kind,
      @RequestBody(required = false) JsonNode body) {
    return designs.save(actor(), eventId, kind, body);
  }

  private static UUID actor() {
    return OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication())
        .userId();
  }
}
