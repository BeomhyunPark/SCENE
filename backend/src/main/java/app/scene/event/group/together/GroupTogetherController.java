package app.scene.event.group.together;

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

/** 꼭 같은 조 (DEC-126 §11, api.md "꼭 같은 조"). Operator session; CSRF on writes. */
@RestController
public class GroupTogetherController {

  private static final String BASE = "/api/v1/operator/events/{eventId}/group-togethers";

  private final GroupTogetherService togethers;

  public GroupTogetherController(GroupTogetherService togethers) {
    this.togethers = togethers;
  }

  @GetMapping(BASE)
  GroupTogetherService.Pairs list(@PathVariable UUID eventId) {
    return togethers.list(actor(), eventId);
  }

  @PostMapping(BASE)
  ResponseEntity<GroupTogetherService.Pair> add(
      @PathVariable UUID eventId, @RequestBody(required = false) JsonNode body) {
    return ResponseEntity.status(HttpStatus.CREATED).body(togethers.add(actor(), eventId, body));
  }

  @DeleteMapping(BASE + "/{togetherId}")
  ResponseEntity<Void> delete(@PathVariable UUID eventId, @PathVariable UUID togetherId) {
    togethers.delete(actor(), eventId, togetherId);
    return ResponseEntity.noContent().build();
  }

  private static UUID actor() {
    return OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication())
        .userId();
  }
}
