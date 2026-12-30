package app.scene.event.oneline;

import app.scene.event.oneline.OneLineViews.Applied;
import app.scene.event.oneline.OneLineViews.Availability;
import app.scene.event.oneline.OneLineViews.Preview;
import app.scene.identity.OperatorPrincipal;
import java.util.UUID;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

/** 참가자 빠른 수정 (DEC-179): what a line would change, then the rows the operator kept. */
@RestController
public class OneLineController {

  private final OneLineReader reader;
  private final OneLineApplier applier;

  public OneLineController(OneLineReader reader, OneLineApplier applier) {
    this.reader = reader;
    this.applier = applier;
  }

  @GetMapping("/api/v1/operator/events/{eventId}/one-line")
  Availability availability(@PathVariable UUID eventId) {
    return new Availability(reader.available(actor(), eventId));
  }

  @PostMapping("/api/v1/operator/events/{eventId}/one-line")
  Preview preview(@PathVariable UUID eventId, @RequestBody(required = false) JsonNode body) {
    return reader.preview(actor(), eventId, body);
  }

  @PostMapping("/api/v1/operator/events/{eventId}/one-line/apply")
  Applied apply(@PathVariable UUID eventId, @RequestBody(required = false) JsonNode body) {
    reader.requireOn();
    return applier.apply(actor(), eventId, body);
  }

  private static UUID actor() {
    return OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication())
        .userId();
  }
}
