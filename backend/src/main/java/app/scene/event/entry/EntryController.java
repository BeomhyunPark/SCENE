package app.scene.event.entry;

import app.scene.identity.OperatorPrincipal;
import jakarta.servlet.http.HttpServletRequest;
import java.util.UUID;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

/** The event's short participant address (#555). Neither route writes audit rows. */
@RestController
public class EntryController {

  private final EntryService entries;

  public EntryController(EntryService entries) {
    this.entries = entries;
  }

  @GetMapping("/api/v1/operator/events/{eventId}/entry")
  EventEntry operator(@PathVariable UUID eventId) {
    UUID actor =
        OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication()).userId();
    return entries.operator(actor, eventId);
  }

  @GetMapping("/api/v1/public/entries/{code}")
  PublicEntry resolve(@PathVariable String code, HttpServletRequest request) {
    return entries.resolve(code, request.getRemoteAddr());
  }
}
