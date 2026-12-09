package app.scene.space.plan;

import app.scene.identity.OperatorPrincipal;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

/**
 * The organization's plan (#889, api.md "조직 플랜"). Operator session, OWNER only; another role gets
 * {@code 403 FORBIDDEN}. Responses are {@code Cache-Control: no-store}.
 */
@RestController
public class SpacePlanController {

  private final SpacePlans plans;

  public SpacePlanController(SpacePlans plans) {
    this.plans = plans;
  }

  @GetMapping("/api/v1/operator/spaces/{spaceId}/plan")
  ResponseEntity<SpacePlanView> read(@PathVariable UUID spaceId) {
    UUID actorId =
        OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication()).userId();
    return ResponseEntity.ok()
        .cacheControl(CacheControl.noStore())
        .body(plans.view(actorId, spaceId));
  }
}
