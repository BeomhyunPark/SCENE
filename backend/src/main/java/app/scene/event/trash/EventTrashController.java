package app.scene.event.trash;

import app.scene.identity.OperatorPrincipal;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

/** Event trash (#888). Delete and restore answer 204 with no body. */
@RestController
public class EventTrashController {

  private final EventTrashService trash;

  public EventTrashController(EventTrashService trash) {
    this.trash = trash;
  }

  @DeleteMapping("/api/v1/operator/events/{eventId}")
  ResponseEntity<Void> moveToTrash(@PathVariable UUID eventId) {
    trash.moveToTrash(actor(), eventId);
    return ResponseEntity.noContent().build();
  }

  @PostMapping("/api/v1/operator/events/{eventId}/restore")
  ResponseEntity<Void> restore(@PathVariable UUID eventId) {
    trash.restore(actor(), eventId);
    return ResponseEntity.noContent().build();
  }

  @GetMapping("/api/v1/operator/spaces/{spaceId}/events/trash")
  Map<String, List<TrashedEventItem>> list(@PathVariable UUID spaceId) {
    return Map.of("items", trash.list(actor(), spaceId));
  }

  private static UUID actor() {
    return OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication())
        .userId();
  }
}
