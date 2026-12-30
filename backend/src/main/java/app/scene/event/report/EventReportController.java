package app.scene.event.report;

import app.scene.event.report.mapper.EventReportMapper;
import app.scene.event.retrospective.RetrospectiveService;
import app.scene.identity.OperatorPrincipal;
import java.util.UUID;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

/**
 * {@code GET /api/v1/operator/events/{eventId}/report} (DEC-183): read by whoever reads the
 * retrospective, in every event status. The screen takes money, survey and the retrospective from
 * their own endpoints, so each keeps its own permission.
 */
@RestController
public class EventReportController {

  private final RetrospectiveService retrospectives;
  private final EventReportMapper reports;

  public EventReportController(RetrospectiveService retrospectives, EventReportMapper reports) {
    this.retrospectives = retrospectives;
    this.reports = reports;
  }

  @GetMapping("/api/v1/operator/events/{eventId}/report")
  EventReport read(@PathVariable UUID eventId) {
    UUID actorId =
        OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication()).userId();
    return reports.counts(retrospectives.openToRead(actorId, eventId), eventId);
  }
}
