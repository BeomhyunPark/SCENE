package app.scene.event.feature;

import app.scene.identity.OperatorPrincipal;
import java.util.UUID;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Event features read, turn on ({@code PUT}) and turn off ({@code DELETE}) (DEC-120, #1003). No
 * body. {@code Idempotency-Key} is not read; both writes are idempotent.
 */
@RestController
public class EventFeatureController {

  private final EventFeatureService features;

  public EventFeatureController(EventFeatureService features) {
    this.features = features;
  }

  @GetMapping("/api/v1/operator/events/{eventId}/features")
  EventFeatures read(@PathVariable UUID eventId) {
    return features.read(actor(), eventId);
  }

  @PutMapping("/api/v1/operator/events/{eventId}/features/{feature}")
  EventFeatures enable(@PathVariable UUID eventId, @PathVariable String feature) {
    return features.set(actor(), eventId, feature, true);
  }

  @DeleteMapping("/api/v1/operator/events/{eventId}/features/{feature}")
  EventFeatures disable(@PathVariable UUID eventId, @PathVariable String feature) {
    return features.set(actor(), eventId, feature, false);
  }

  private static UUID actor() {
    return OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication())
        .userId();
  }
}
