package app.scene.event.fee;

import app.scene.identity.OperatorPrincipal;
import java.util.UUID;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

/**
 * Operator 회비 (DEC-132, api.md "회비"): the list, the settings and one person's 입금 확인. Writes need
 * CSRF. The participant view is {@link ParticipantFeeController}.
 */
@RestController
public class FeeController {

  private static final String BASE = "/api/v1/operator/events/{eventId}/fees";

  private final FeeService fees;

  public FeeController(FeeService fees) {
    this.fees = fees;
  }

  @GetMapping(BASE)
  FeeViews.Board board(@PathVariable UUID eventId) {
    return fees.board(actor(), eventId);
  }

  @PutMapping(BASE + "/settings")
  FeeViews.Settings settings(
      @PathVariable UUID eventId, @RequestBody(required = false) JsonNode body) {
    return fees.saveSettings(actor(), eventId, body);
  }

  @PatchMapping(BASE + "/people/{participantId}")
  FeeViews.Person person(
      @PathVariable UUID eventId,
      @PathVariable UUID participantId,
      @RequestBody(required = false) JsonNode body) {
    return fees.savePerson(actor(), eventId, participantId, body);
  }

  private static UUID actor() {
    return OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication())
        .userId();
  }
}
