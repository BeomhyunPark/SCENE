package app.scene.event.printout;

import app.scene.identity.OperatorPrincipal;
import java.util.UUID;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

/** The print sheets read (api.md "인쇄본"). */
@RestController
public class PrintoutController {

  private final PrintoutService printouts;

  public PrintoutController(PrintoutService printouts) {
    this.printouts = printouts;
  }

  @GetMapping("/api/v1/operator/events/{eventId}/printout")
  Printout printout(@PathVariable UUID eventId) {
    UUID actor =
        OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication()).userId();
    return printouts.read(actor, eventId);
  }
}
