package app.scene.event.schedule.paste;

import app.scene.ai.AiEventStream;
import app.scene.common.error.AppErrors;
import app.scene.common.error.SceneException;
import app.scene.identity.OperatorPrincipal;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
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
import tools.jackson.databind.json.JsonMapper;

/**
 * 일정표 붙여넣기 (DEC-104, api.md "일정표 붙여넣기"). Operator session; POST needs CSRF. No audit: nothing is
 * saved here.
 *
 * <ul>
 *   <li>{@code GET /api/v1/operator/schedule-paste}: {@code {available}}. {@code false} when the
 *       server has no key; the screen shows no button.
 *   <li>{@code POST /api/v1/operator/events/{eventId}/schedule-paste}: {@code {text}} → {@code
 *       {items}}.
 *   <li>{@code POST /api/v1/operator/events/{eventId}/schedule-draft/stream} (DEC-149): the same
 *       body, all of it optional → rows one by one as server-sent events ({@link AiEventStream}).
 * </ul>
 */
@RestController
public class SchedulePasteController {

  private final SchedulePaste paste;
  private final ScheduleDraft draft;
  private final JsonMapper json;
  private final AppErrors errors;

  public SchedulePasteController(
      SchedulePaste paste, ScheduleDraft draft, JsonMapper json, AppErrors errors) {
    this.paste = paste;
    this.draft = draft;
    this.json = json;
    this.errors = errors;
  }

  record Availability(boolean available) {}

  @GetMapping("/api/v1/operator/schedule-paste")
  ResponseEntity<Availability> availability() {
    actor();
    return ResponseEntity.ok()
        .cacheControl(CacheControl.noStore())
        .body(new Availability(paste.available()));
  }

  @PostMapping("/api/v1/operator/events/{eventId}/schedule-paste")
  SchedulePaste.Result read(
      @PathVariable UUID eventId, @RequestBody(required = false) JsonNode body) {
    return paste.read(actor(), eventId, body);
  }

  /** A failure before the first row is a problem response; after it, a {@code failed} event. */
  @PostMapping("/api/v1/operator/events/{eventId}/schedule-draft/stream")
  void draft(
      @PathVariable UUID eventId,
      @RequestBody(required = false) JsonNode body,
      HttpServletRequest request,
      HttpServletResponse response) {
    AiEventStream stream = new AiEventStream(response, json);
    try {
      draft.draft(actor(), eventId, body, row -> stream.item("item", row));
      stream.done();
    } catch (SceneException e) {
      if (!stream.started()) {
        throw e;
      }
      errors.record(e, request);
      stream.failed(e.code().name());
    }
  }

  private static UUID actor() {
    return OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication())
        .userId();
  }
}
