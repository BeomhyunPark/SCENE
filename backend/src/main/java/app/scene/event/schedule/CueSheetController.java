package app.scene.event.schedule;

import app.scene.event.schedule.CueSheetViews.Sheet;
import app.scene.identity.OperatorPrincipal;
import java.util.UUID;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

/** 큐시트 of one schedule item (DEC-177, api.md "큐시트"). */
@RestController
public class CueSheetController {

  private static final String BASE =
      "/api/v1/operator/events/{eventId}/schedule/items/{itemId}/cues";

  private final CueSheetService sheets;

  public CueSheetController(CueSheetService sheets) {
    this.sheets = sheets;
  }

  @GetMapping(BASE)
  Sheet read(@PathVariable UUID eventId, @PathVariable UUID itemId) {
    return sheets.read(actor(), eventId, itemId);
  }

  @PutMapping(BASE)
  Sheet save(
      @PathVariable UUID eventId,
      @PathVariable UUID itemId,
      @RequestBody(required = false) JsonNode body) {
    return sheets.save(actor(), eventId, itemId, body);
  }

  /** Moves the running cue: 다음, or back to undo a press. */
  @PostMapping(BASE + "/current")
  Sheet current(
      @PathVariable UUID eventId,
      @PathVariable UUID itemId,
      @RequestBody(required = false) JsonNode body) {
    return sheets.moveTo(actor(), eventId, itemId, body);
  }

  private static UUID actor() {
    return OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication())
        .userId();
  }
}
