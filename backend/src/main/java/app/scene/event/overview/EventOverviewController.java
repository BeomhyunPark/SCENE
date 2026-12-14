package app.scene.event.overview;

import app.scene.identity.OperatorPrincipal;
import java.util.UUID;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

/**
 * 행사 개요 (#1208): {@code GET} and {@code PUT /api/v1/operator/events/{eventId}/overview} with {@code
 * {purpose, audience, budgetWon}}. PUT needs CSRF and replaces all three.
 */
@RestController
public class EventOverviewController {

  private final EventOverviewService overviews;

  public EventOverviewController(EventOverviewService overviews) {
    this.overviews = overviews;
  }

  @GetMapping("/api/v1/operator/events/{eventId}/overview")
  EventOverview read(@PathVariable UUID eventId) {
    return overviews.read(actor(), eventId);
  }

  @PutMapping("/api/v1/operator/events/{eventId}/overview")
  EventOverview write(@PathVariable UUID eventId, @RequestBody JsonNode body) {
    return overviews.write(actor(), eventId, body);
  }

  private static UUID actor() {
    return OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication())
        .userId();
  }
}
