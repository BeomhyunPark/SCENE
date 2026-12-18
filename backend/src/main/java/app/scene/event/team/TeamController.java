package app.scene.event.team;

import app.scene.identity.OperatorPrincipal;
import app.scene.space.ListedEventOperator;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

/** 팀 (#1273). Writes are the event OWNER's and need CSRF. */
@RestController
public class TeamController {

  private static final String BASE = "/api/v1/operator/events/{eventId}/teams";

  private final TeamService teams;

  public TeamController(TeamService teams) {
    this.teams = teams;
  }

  @GetMapping(BASE)
  TeamViews.Board list(@PathVariable UUID eventId) {
    return teams.list(actor(), eventId);
  }

  @PostMapping(BASE)
  @ResponseStatus(HttpStatus.CREATED)
  TeamViews.Team create(@PathVariable UUID eventId, @RequestBody(required = false) JsonNode body) {
    return teams.create(actor(), eventId, body);
  }

  @PatchMapping(BASE + "/{teamId}")
  TeamViews.Team rename(
      @PathVariable UUID eventId,
      @PathVariable UUID teamId,
      @RequestBody(required = false) JsonNode body) {
    return teams.rename(actor(), eventId, teamId, body);
  }

  @DeleteMapping(BASE + "/{teamId}")
  void delete(@PathVariable UUID eventId, @PathVariable UUID teamId) {
    teams.delete(actor(), eventId, teamId);
  }

  @PutMapping("/api/v1/operator/events/{eventId}/operators/{userId}/team")
  ListedEventOperator move(
      @PathVariable UUID eventId,
      @PathVariable UUID userId,
      @RequestBody(required = false) JsonNode body) {
    return teams.moveOperator(actor(), eventId, userId, body);
  }

  private static UUID actor() {
    return OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication())
        .userId();
  }
}
