package app.scene.event.headcount;

import app.scene.event.headcount.HeadcountViews.Contact;
import app.scene.event.headcount.HeadcountViews.Headcount;
import app.scene.event.headcount.HeadcountViews.Lead;
import app.scene.event.headcount.HeadcountViews.RideCount;
import app.scene.identity.OperatorPrincipal;
import java.util.List;
import java.util.UUID;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

/** 인원 확인 of the vehicles on the operator's 차량 screen (DEC-176, api.md "인원 확인"). */
@RestController
public class HeadcountController {

  private static final String RIDES = "/api/v1/operator/events/{eventId}/headcounts/rides";

  private final OperatorHeadcountService headcounts;

  public HeadcountController(OperatorHeadcountService headcounts) {
    this.headcounts = headcounts;
  }

  @GetMapping(RIDES)
  List<RideCount> counts(@PathVariable UUID eventId) {
    return headcounts.counts(actor(), eventId);
  }

  @PutMapping("/api/v1/operator/events/{eventId}/rides/{rideId}/lead")
  Lead lead(
      @PathVariable UUID eventId,
      @PathVariable UUID rideId,
      @RequestBody(required = false) JsonNode body) {
    return headcounts.lead(actor(), eventId, rideId, body);
  }

  @GetMapping(RIDES + "/{rideId}")
  Headcount view(@PathVariable UUID eventId, @PathVariable UUID rideId) {
    return headcounts.view(actor(), eventId, rideId);
  }

  @PutMapping(RIDES + "/{rideId}/members/{participantId}")
  Headcount mark(
      @PathVariable UUID eventId,
      @PathVariable UUID rideId,
      @PathVariable UUID participantId,
      @RequestBody(required = false) JsonNode body) {
    return headcounts.mark(actor(), eventId, rideId, participantId, body);
  }

  @DeleteMapping(RIDES + "/{rideId}/members")
  Headcount restart(@PathVariable UUID eventId, @PathVariable UUID rideId) {
    return headcounts.restart(actor(), eventId, rideId);
  }

  @GetMapping(RIDES + "/{rideId}/members/{participantId}/contact")
  Contact contact(
      @PathVariable UUID eventId, @PathVariable UUID rideId, @PathVariable UUID participantId) {
    return headcounts.contact(actor(), eventId, rideId, participantId);
  }

  private static UUID actor() {
    return OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication())
        .userId();
  }
}
