package app.scene.event.group.separation;

import app.scene.identity.OperatorPrincipal;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

/** 같은 조 피하기 (DEC-123, api.md "같은 조 피하기"). Operator session; CSRF on writes. */
@RestController
public class GroupSeparationController {

  private static final String BASE = "/api/v1/operator/events/{eventId}/group-separations";

  private final GroupSeparationService separations;

  public GroupSeparationController(GroupSeparationService separations) {
    this.separations = separations;
  }

  @GetMapping(BASE)
  GroupSeparationService.Pairs list(@PathVariable UUID eventId) {
    return separations.list(actor(), eventId);
  }

  @PostMapping(BASE)
  ResponseEntity<GroupSeparationService.Pair> add(
      @PathVariable UUID eventId, @RequestBody(required = false) JsonNode body) {
    return ResponseEntity.status(HttpStatus.CREATED).body(separations.add(actor(), eventId, body));
  }

  @DeleteMapping(BASE + "/{separationId}")
  ResponseEntity<Void> delete(@PathVariable UUID eventId, @PathVariable UUID separationId) {
    separations.delete(actor(), eventId, separationId);
    return ResponseEntity.noContent().build();
  }

  private static UUID actor() {
    return OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication())
        .userId();
  }
}
