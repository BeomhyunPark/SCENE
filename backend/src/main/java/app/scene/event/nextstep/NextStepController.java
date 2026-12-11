package app.scene.event.nextstep;

import app.scene.identity.OperatorPrincipal;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * 다음 할 일 (DEC-122, api.md "다음 할 일"). Operator session; POST needs CSRF. No audit: nothing is saved.
 *
 * <ul>
 *   <li>{@code GET /api/v1/operator/events/{eventId}/next-steps}: {@code {eventStatus,
 *       askAvailable, steps: [{action, count, feature}]}}, at most three, by code rules.
 *   <li>{@code POST /api/v1/operator/events/{eventId}/next-steps/ask}: no body → {@code {steps:
 *       [{action, count, feature, reason}]}}, at most three, ordered by the AI.
 * </ul>
 */
@RestController
public class NextStepController {

  private final NextSteps steps;
  private final NextStepAsk ask;

  public NextStepController(NextSteps steps, NextStepAsk ask) {
    this.steps = steps;
    this.ask = ask;
  }

  @GetMapping("/api/v1/operator/events/{eventId}/next-steps")
  ResponseEntity<NextSteps.Steps> read(@PathVariable UUID eventId) {
    return ResponseEntity.ok()
        .cacheControl(CacheControl.noStore())
        .body(steps.read(actor(), eventId));
  }

  @PostMapping("/api/v1/operator/events/{eventId}/next-steps/ask")
  NextStepAsk.Result ask(@PathVariable UUID eventId) {
    return ask.ask(actor(), eventId);
  }

  private static UUID actor() {
    return OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication())
        .userId();
  }
}
