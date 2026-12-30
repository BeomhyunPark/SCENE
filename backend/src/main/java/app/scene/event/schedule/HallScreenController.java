package app.scene.event.schedule;

import app.scene.identity.OperatorPrincipal;
import java.util.UUID;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

/** 집회장 큰 화면 (DEC-186, api.md "집회장 큰 화면"). */
@RestController
public class HallScreenController {

  private final HallScreenService screens;

  public HallScreenController(HallScreenService screens) {
    this.screens = screens;
  }

  @GetMapping("/api/v1/operator/events/{eventId}/schedule/items/{itemId}/hall-screen")
  HallScreenService.Screen read(@PathVariable UUID eventId, @PathVariable UUID itemId) {
    return screens.read(
        OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication()).userId(),
        eventId,
        itemId);
  }
}
