package app.scene.ai.credit;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.event.lifecycle.EventAccessGate;
import app.scene.identity.OperatorPrincipal;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

/**
 * AI credits left (#857, api.md "AI 크레딧"). Operator session.
 *
 * <ul>
 *   <li>{@code GET /api/v1/operator/events/{eventId}/ai-credits}: the event's space this month,
 *       {@code {limit, used, remaining, resetsOn}}. Who may read the event may read it. Asked
 *       through an event because the AI buttons are on event screens; the pool is the space's.
 * </ul>
 */
@RestController
public class AiCreditController {

  private final AiCredits credits;
  private final EventAccessGate gate;

  public AiCreditController(AiCredits credits, EventAccessGate gate) {
    this.credits = credits;
    this.gate = gate;
  }

  @GetMapping("/api/v1/operator/events/{eventId}/ai-credits")
  ResponseEntity<AiCredits.Balance> balance(@PathVariable UUID eventId) {
    UUID actorId =
        OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication()).userId();
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!gate.mayRead(opened) && !opened.membership().seesEveryEvent()) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    return ResponseEntity.ok()
        .cacheControl(CacheControl.noStore())
        .body(credits.balance(opened.location().spaceId()));
  }
}
