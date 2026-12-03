package app.scene.event.history;

import app.scene.identity.OperatorPrincipal;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** {@code GET …/history} (I7 #280, DEC-094). Operator session, {@code no-store}, read only. */
@RestController
public class HistoryController {

  private final HistoryService history;

  public HistoryController(HistoryService history) {
    this.history = history;
  }

  @GetMapping("/api/v1/operator/events/{eventId}/history")
  ResponseEntity<HistoryPage> page(
      @PathVariable UUID eventId,
      @RequestParam(required = false) String category,
      @RequestParam(required = false) String cursor,
      @RequestParam(required = false) String limit) {
    UUID actor =
        OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication()).userId();
    HistoryPage page = history.page(actor, eventId, HistoryQuery.parse(category, cursor, limit));
    return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(page);
  }
}
