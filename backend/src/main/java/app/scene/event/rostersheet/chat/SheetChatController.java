package app.scene.event.rostersheet.chat;

import app.scene.identity.OperatorPrincipal;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

/**
 * 시트 AI 채팅 (#856). Operator session; POST needs CSRF. No audit: nothing is saved here (the
 * operator's "적용" goes through {@code roster-sheet/ops}, which audits).
 *
 * <ul>
 *   <li>{@code GET /api/v1/operator/sheet-chat}: {@code {available}}; {@code false} without a key.
 *   <li>{@code POST /api/v1/operator/events/{eventId}/roster-sheet/chat}: {@code {message, sheet,
 *       retry?, history?, tabs?}} → {@code {kind, summary, columnLabel, formula, tabName,
 *       newTabName, cells, formats, rules}}. {@code history} is the panel's earlier turns ({@code
 *       {ask, kind, summary, tabName, applied}}), {@code tabs} the tabs it made or changed with the
 *       cells the model wrote there ({@code {name, cells}}; #869).
 * </ul>
 */
@RestController
public class SheetChatController {

  private final SheetChat chat;

  public SheetChatController(SheetChat chat) {
    this.chat = chat;
  }

  record Availability(boolean available) {}

  @GetMapping("/api/v1/operator/sheet-chat")
  ResponseEntity<Availability> availability() {
    actor();
    return ResponseEntity.ok()
        .cacheControl(CacheControl.noStore())
        .body(new Availability(chat.available()));
  }

  @PostMapping("/api/v1/operator/events/{eventId}/roster-sheet/chat")
  SheetChat.Result ask(@PathVariable UUID eventId, @RequestBody(required = false) JsonNode body) {
    return chat.ask(actor(), eventId, body);
  }

  private static UUID actor() {
    return OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication())
        .userId();
  }
}
