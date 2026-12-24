package app.scene.event.expense;

import app.scene.common.sheet.ProtectedSheet;
import app.scene.event.feature.EventFeature;
import app.scene.event.feature.EventFeatureRepository;
import app.scene.event.lifecycle.EventAccessGate;
import app.scene.identity.OperatorPrincipal;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

/**
 * Operator 지출 (DEC-159, api.md "지출"). Writes need CSRF. The photo and the two files are GETs that
 * only read, behind {@code FINANCE_READ}.
 */
@RestController
public class ExpenseController {

  private static final String BASE = "/api/v1/operator/events/{eventId}/expenses";

  private final ExpenseService expenses;
  private final EventAccessGate gate;
  private final EventFeatureRepository features;

  public ExpenseController(
      ExpenseService expenses, EventAccessGate gate, EventFeatureRepository features) {
    this.expenses = expenses;
    this.gate = gate;
    this.features = features;
  }

  @GetMapping(BASE)
  ExpenseViews.Board board(@PathVariable UUID eventId) {
    return expenses.board(actor(), eventId);
  }

  @PostMapping(BASE)
  ExpenseViews.Item add(@PathVariable UUID eventId, @RequestBody(required = false) JsonNode body) {
    return expenses.add(actor(), eventId, body);
  }

  @PatchMapping(BASE + "/{expenseId}")
  ExpenseViews.Item update(
      @PathVariable UUID eventId,
      @PathVariable UUID expenseId,
      @RequestBody(required = false) JsonNode body) {
    return expenses.update(actor(), eventId, expenseId, body);
  }

  @DeleteMapping(BASE + "/{expenseId}")
  ResponseEntity<Void> delete(@PathVariable UUID eventId, @PathVariable UUID expenseId) {
    expenses.delete(actor(), eventId, expenseId);
    return ResponseEntity.noContent().build();
  }

  @PutMapping(BASE + "/settings")
  ExpenseViews.Settings settings(
      @PathVariable UUID eventId, @RequestBody(required = false) JsonNode body) {
    return expenses.saveSettings(actor(), eventId, body);
  }

  /** The photo never changes, so the browser may keep it for a day, only for this user. */
  @GetMapping(BASE + "/{expenseId}/photo")
  ResponseEntity<byte[]> photo(@PathVariable UUID eventId, @PathVariable UUID expenseId) {
    ExpensePhoto photo = expenses.photo(actor(), eventId, expenseId);
    return ResponseEntity.ok()
        .contentType(MediaType.parseMediaType(photo.mediaType()))
        .cacheControl(CacheControl.maxAge(Duration.ofDays(1)).cachePrivate())
        .body(photo.data());
  }

  @GetMapping(BASE + "/export")
  ResponseEntity<byte[]> export(@PathVariable UUID eventId) {
    UUID actor = actor();
    ExpenseFiles.Data data = expenses.data(actor, eventId);
    boolean withFee =
        features
            .find(gate.open(actor, eventId).location().spaceId(), eventId)
            .contains(EventFeature.FEES);
    return file(ExpenseFiles.sheet(data, withFee), "정산표.xlsx", ProtectedSheet.CONTENT_TYPE);
  }

  @GetMapping(BASE + "/photos")
  ResponseEntity<byte[]> photos(@PathVariable UUID eventId) {
    return file(ExpenseFiles.photos(expenses.data(actor(), eventId)), "영수증.zip", "application/zip");
  }

  private static ResponseEntity<byte[]> file(byte[] body, String name, String type) {
    return ResponseEntity.ok()
        .contentType(MediaType.parseMediaType(type))
        .header(
            HttpHeaders.CONTENT_DISPOSITION,
            ContentDisposition.attachment()
                .filename(name, StandardCharsets.UTF_8)
                .build()
                .toString())
        .cacheControl(CacheControl.noStore())
        .body(body);
  }

  private static UUID actor() {
    return OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication())
        .userId();
  }
}
