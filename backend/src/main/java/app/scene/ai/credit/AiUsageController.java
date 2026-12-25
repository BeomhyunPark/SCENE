package app.scene.ai.credit;

import app.scene.identity.OperatorPrincipal;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** AI 사용 내역 (DEC-164, api.md "AI 크레딧"). Operator session; {@code Cache-Control: no-store}. */
@RestController
public class AiUsageController {

  private final AiUsageHistory history;

  public AiUsageController(AiUsageHistory history) {
    this.history = history;
  }

  @GetMapping("/api/v1/operator/ai-usage")
  ResponseEntity<AiUsagePage> list(
      @RequestParam(required = false) UUID spaceId,
      @RequestParam(required = false) Long before,
      @RequestParam(required = false) Integer limit) {
    UUID actorId =
        OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication()).userId();
    return ResponseEntity.ok()
        .cacheControl(CacheControl.noStore())
        .body(history.page(actorId, spaceId, before, limit));
  }
}
