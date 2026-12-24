package app.scene.event.capacity;

import app.scene.identity.OperatorPrincipal;
import java.util.UUID;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

/** Operator 정원과 대기 (DEC-158). Writes need CSRF and {@code PARTICIPANT_WRITE}. */
@RestController
public class CapacityController {

  private static final String BASE = "/api/v1/operator/events/{eventId}/capacity";

  private final CapacityService capacities;

  public CapacityController(CapacityService capacities) {
    this.capacities = capacities;
  }

  @GetMapping(BASE)
  CapacityViews.State state(@PathVariable UUID eventId) {
    return capacities.state(actor(), eventId);
  }

  @PutMapping(BASE)
  CapacityViews.State save(
      @PathVariable UUID eventId, @RequestBody(required = false) JsonNode body) {
    return capacities.save(actor(), eventId, body);
  }

  @DeleteMapping(BASE)
  CapacityViews.State remove(@PathVariable UUID eventId, @RequestParam int expectedVersion) {
    return capacities.remove(actor(), eventId, expectedVersion);
  }

  @PostMapping(BASE + "/draw")
  CapacityViews.State draw(@PathVariable UUID eventId) {
    return capacities.draw(actor(), eventId);
  }

  @PostMapping(BASE + "/participants/{participantId}/confirm")
  CapacityViews.Confirmed confirm(@PathVariable UUID eventId, @PathVariable UUID participantId) {
    return capacities.confirm(actor(), eventId, participantId);
  }

  private static UUID actor() {
    return OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication())
        .userId();
  }
}
