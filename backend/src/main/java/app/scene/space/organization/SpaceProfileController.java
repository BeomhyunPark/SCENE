package app.scene.space.organization;

import app.scene.identity.OperatorPrincipal;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

/** DEC-097: make an organization when you have none, and its profile on organization settings. */
@RestController
public class SpaceProfileController {

  private final SpaceProfileService spaces;

  public SpaceProfileController(SpaceProfileService spaces) {
    this.spaces = spaces;
  }

  @PostMapping("/api/v1/operator/spaces")
  ResponseEntity<CreatedSpace> create(@RequestBody(required = false) JsonNode body) {
    OperatorPrincipal principal = principal();
    return ResponseEntity.status(HttpStatus.CREATED)
        .body(spaces.create(principal.userId(), principal.email(), body));
  }

  @PostMapping("/api/v1/operator/spaces/{spaceId}/terms-agreement")
  ResponseEntity<Void> agreeTerms(
      @PathVariable UUID spaceId, @RequestBody(required = false) JsonNode body) {
    spaces.agreeTerms(principal().userId(), spaceId, body);
    return ResponseEntity.noContent().build();
  }

  @GetMapping("/api/v1/operator/spaces/{spaceId}/profile")
  SpaceProfile read(@PathVariable UUID spaceId) {
    return spaces.read(principal().userId(), spaceId);
  }

  @PutMapping("/api/v1/operator/spaces/{spaceId}/profile")
  SpaceProfile replace(@PathVariable UUID spaceId, @RequestBody(required = false) JsonNode body) {
    return spaces.replace(principal().userId(), spaceId, body);
  }

  private static OperatorPrincipal principal() {
    return OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication());
  }
}
