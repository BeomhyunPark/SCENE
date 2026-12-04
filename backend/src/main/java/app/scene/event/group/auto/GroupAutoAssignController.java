package app.scene.event.group.auto;

import app.scene.identity.OperatorPrincipal;
import java.util.UUID;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

/**
 * Group auto assignment (DEC-100, api.md "조 자동 편성"). Operator session; CSRF. {@code POST
 * /api/v1/operator/events/{eventId}/groups/auto-assign} with {@code {expectedBoardVersion}} →
 * {@code {placed, method, boardVersion}}.
 */
@RestController
public class GroupAutoAssignController {

  private final GroupAutoAssign auto;

  public GroupAutoAssignController(GroupAutoAssign auto) {
    this.auto = auto;
  }

  @PostMapping("/api/v1/operator/events/{eventId}/groups/auto-assign")
  GroupAutoAssign.Result assign(
      @PathVariable UUID eventId, @RequestBody(required = false) JsonNode body) {
    UUID actor =
        OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication()).userId();
    return auto.assign(actor, eventId, body);
  }
}
