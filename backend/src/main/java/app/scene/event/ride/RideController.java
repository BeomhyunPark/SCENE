package app.scene.event.ride;

import app.scene.event.ride.RideViews.Assigned;
import app.scene.event.ride.RideViews.Board;
import app.scene.event.ride.RideViews.BoardVersion;
import app.scene.event.ride.RideViews.PublishResult;
import app.scene.event.ride.RideViews.RideDeleted;
import app.scene.event.ride.RideViews.RideWritten;
import app.scene.identity.OperatorPrincipal;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

/**
 * Operator ride board, working-copy writes and publication (api.md "차량"). The participant view is
 * {@link ParticipantRideController}.
 */
@RestController
public class RideController {

  private static final String BASE = "/api/v1/operator/events/{eventId}";

  private final RideService rides;

  public RideController(RideService rides) {
    this.rides = rides;
  }

  @GetMapping(BASE + "/ride-board")
  Board board(
      @PathVariable UUID eventId,
      @RequestParam(required = false) String leg,
      @RequestParam(required = false) String kind) {
    return rides.board(actor(), eventId, leg, kind);
  }

  @PostMapping(BASE + "/rides")
  ResponseEntity<RideWritten> create(
      @PathVariable UUID eventId, @RequestBody(required = false) JsonNode body) {
    return ResponseEntity.status(HttpStatus.CREATED).body(rides.create(actor(), eventId, body));
  }

  @PutMapping(BASE + "/rides/order")
  BoardVersion reorder(@PathVariable UUID eventId, @RequestBody(required = false) JsonNode body) {
    return rides.reorder(actor(), eventId, body);
  }

  @PatchMapping(BASE + "/rides/{rideId}")
  RideWritten update(
      @PathVariable UUID eventId,
      @PathVariable UUID rideId,
      @RequestBody(required = false) JsonNode body) {
    return rides.update(actor(), eventId, rideId, body);
  }

  @DeleteMapping(BASE + "/rides/{rideId}")
  RideDeleted delete(
      @PathVariable UUID eventId,
      @PathVariable UUID rideId,
      @RequestParam(required = false) String expectedVersion) {
    return rides.delete(actor(), eventId, rideId, expectedVersion);
  }

  @PostMapping(BASE + "/ride-assignments")
  Assigned assign(@PathVariable UUID eventId, @RequestBody(required = false) JsonNode body) {
    return rides.assign(actor(), eventId, body);
  }

  @PostMapping(BASE + "/rides/publish")
  PublishResult publish(@PathVariable UUID eventId, @RequestBody(required = false) JsonNode body) {
    return rides.publish(actor(), eventId, body);
  }

  private static UUID actor() {
    return OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication())
        .userId();
  }
}
