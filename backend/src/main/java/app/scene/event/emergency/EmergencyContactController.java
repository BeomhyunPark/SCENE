package app.scene.event.emergency;

import app.scene.identity.OperatorPrincipal;
import java.util.UUID;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

/**
 * Operator 비상 연락 (DEC-160, api.md "비상 연락"). The save needs CSRF. The participant reads the lines
 * from {@code GET /participant/home}.
 */
@RestController
public class EmergencyContactController {

  private static final String PATH = "/api/v1/operator/events/{eventId}/emergency-contacts";

  private final EmergencyContactService contacts;

  public EmergencyContactController(EmergencyContactService contacts) {
    this.contacts = contacts;
  }

  @GetMapping(PATH)
  EmergencyContactService.Contacts read(@PathVariable UUID eventId) {
    return contacts.read(actor(), eventId);
  }

  @PutMapping(PATH)
  EmergencyContactService.Contacts save(
      @PathVariable UUID eventId, @RequestBody(required = false) JsonNode body) {
    return contacts.save(actor(), eventId, body);
  }

  private static UUID actor() {
    return OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication())
        .userId();
  }
}
