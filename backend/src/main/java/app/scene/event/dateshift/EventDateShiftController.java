package app.scene.event.dateshift;

import app.scene.event.EventDetail;
import app.scene.identity.OperatorPrincipal;
import java.util.UUID;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

/**
 * Moves the event to new dates of the same length (#916). Does not read {@code Idempotency-Key}.
 */
@RestController
public class EventDateShiftController {

  private final EventDateShiftService shifts;

  public EventDateShiftController(EventDateShiftService shifts) {
    this.shifts = shifts;
  }

  @PostMapping("/api/v1/operator/events/{eventId}/shift-dates")
  EventDetail shift(@PathVariable UUID eventId, @RequestBody(required = false) JsonNode body) {
    return shifts.shift(
        OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication()).userId(),
        eventId,
        body);
  }
}
