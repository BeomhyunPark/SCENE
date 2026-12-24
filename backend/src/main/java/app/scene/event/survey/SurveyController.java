package app.scene.event.survey;

import app.scene.common.sheet.ProtectedSheet;
import app.scene.identity.OperatorPrincipal;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

/** Operator survey: questions, open and close, results and CSV (DEC-116). */
@RestController
public class SurveyController {

  private final SurveyService surveys;

  public SurveyController(SurveyService surveys) {
    this.surveys = surveys;
  }

  @GetMapping("/api/v1/operator/events/{eventId}/survey")
  SurveyView read(@PathVariable UUID eventId) {
    return surveys.read(actor(), eventId);
  }

  @PutMapping("/api/v1/operator/events/{eventId}/survey/questions")
  SurveyView writeQuestions(@PathVariable UUID eventId, @RequestBody JsonNode body) {
    return surveys.writeQuestions(actor(), eventId, body);
  }

  @PostMapping("/api/v1/operator/events/{eventId}/survey/open")
  SurveyView open(@PathVariable UUID eventId) {
    return surveys.open(actor(), eventId);
  }

  @PostMapping("/api/v1/operator/events/{eventId}/survey/close")
  SurveyView close(@PathVariable UUID eventId) {
    return surveys.close(actor(), eventId);
  }

  @GetMapping("/api/v1/operator/events/{eventId}/survey/results")
  ResponseEntity<SurveyResults> results(@PathVariable UUID eventId) {
    return ResponseEntity.ok()
        .cacheControl(CacheControl.noStore())
        .body(surveys.results(actor(), eventId));
  }

  /** Purpose and file password (#1406). */
  record DownloadBody(String purpose, String password) {}

  /** POST with CSRF because each download writes an audit row, like the applicant list. */
  @PostMapping("/api/v1/operator/events/{eventId}/survey/export")
  ResponseEntity<byte[]> export(
      @PathVariable UUID eventId, @RequestBody(required = false) DownloadBody body) {
    SurveyService.ExportFile file =
        surveys.export(
            actor(),
            eventId,
            body == null ? null : body.purpose(),
            body == null ? null : body.password());
    return ResponseEntity.ok()
        .contentType(MediaType.parseMediaType(ProtectedSheet.CONTENT_TYPE))
        .header(
            HttpHeaders.CONTENT_DISPOSITION,
            ContentDisposition.attachment()
                .filename("survey.xlsx", StandardCharsets.UTF_8)
                .build()
                .toString())
        .header("X-Export-Count", Integer.toString(file.count()))
        .cacheControl(CacheControl.noStore())
        .body(file.body());
  }

  private static UUID actor() {
    return OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication())
        .userId();
  }
}
