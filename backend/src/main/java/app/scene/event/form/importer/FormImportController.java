package app.scene.event.form.importer;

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
 * 쓰던 구글 폼 옮기기 (DEC-175, api.md "쓰던 신청서 옮기기"). Operator session; POST needs CSRF. No audit: nothing
 * is saved here.
 *
 * <ul>
 *   <li>{@code GET /api/v1/operator/form-import}: {@code {available}}. {@code false} when the
 *       server has no key; the screen does not offer it.
 *   <li>{@code POST /api/v1/operator/events/{eventId}/form-import}: {@code {text, images}} → {@code
 *       {notice, questions}}.
 * </ul>
 */
@RestController
public class FormImportController {

  private final FormImport forms;

  public FormImportController(FormImport forms) {
    this.forms = forms;
  }

  record Availability(boolean available) {}

  @GetMapping("/api/v1/operator/form-import")
  ResponseEntity<Availability> availability() {
    actor();
    return ResponseEntity.ok()
        .cacheControl(CacheControl.noStore())
        .body(new Availability(forms.available()));
  }

  @PostMapping("/api/v1/operator/events/{eventId}/form-import")
  ImportedForm read(@PathVariable UUID eventId, @RequestBody(required = false) JsonNode body) {
    return forms.read(actor(), eventId, body);
  }

  private static UUID actor() {
    return OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication())
        .userId();
  }
}
