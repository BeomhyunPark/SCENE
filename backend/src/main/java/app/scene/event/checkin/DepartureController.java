package app.scene.event.checkin;

import app.scene.identity.OperatorPrincipal;
import java.util.UUID;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

/** Operator departure routes (#964, api.md "귀가"). Both read {@code Idempotency-Key}. */
@RestController
public class DepartureController {

  private static final String BASE = "/api/v1/operator/events/{eventId}";

  private final DepartureService departures;

  public DepartureController(DepartureService departures) {
    this.departures = departures;
  }

  @PostMapping(BASE + "/departures")
  DepartureResult depart(
      @PathVariable UUID eventId,
      @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
      @RequestBody(required = false) JsonNode body) {
    return departures.depart(actor(), eventId, idempotencyKey, body);
  }

  @PostMapping(BASE + "/departures/{departureId}/cancel")
  DepartureCancelResult cancel(
      @PathVariable UUID eventId,
      @PathVariable UUID departureId,
      @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
      @RequestBody(required = false) JsonNode body) {
    return departures.cancel(actor(), eventId, departureId, idempotencyKey, body);
  }

  /** Several people at once (DEC-135): a family QR or the desk's selection. */
  @PostMapping(BASE + "/departures/batch")
  BatchResult<DepartureResult> batch(
      @PathVariable UUID eventId,
      @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
      @RequestBody(required = false) JsonNode body) {
    return departures.departBatch(actor(), eventId, idempotencyKey, body);
  }

  private static UUID actor() {
    return OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication())
        .userId();
  }
}
