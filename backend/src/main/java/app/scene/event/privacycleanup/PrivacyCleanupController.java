package app.scene.event.privacycleanup;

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

/** 행사 후 참가자 개인정보 삭제 (DEC-113). {@code Idempotency-Key} is not read. */
@RestController
public class PrivacyCleanupController {

  private final PrivacyCleanupService cleanups;

  public PrivacyCleanupController(PrivacyCleanupService cleanups) {
    this.cleanups = cleanups;
  }

  @GetMapping("/api/v1/operator/events/{eventId}/privacy-cleanup")
  PrivacyCleanup read(@PathVariable UUID eventId) {
    return cleanups.read(actor(), eventId);
  }

  @PostMapping("/api/v1/operator/events/{eventId}/privacy-cleanup")
  PrivacyCleanup run(@PathVariable UUID eventId, @RequestBody(required = false) JsonNode body) {
    return cleanups.run(actor(), eventId, body);
  }

  /** 보관 기간 (#1395): {@code {"months": 1|3|6|12}}. */
  @PutMapping("/api/v1/operator/events/{eventId}/privacy-cleanup/retention")
  PrivacyCleanup retention(
      @PathVariable UUID eventId, @RequestBody(required = false) JsonNode body) {
    return cleanups.setRetention(actor(), eventId, body);
  }

  private static UUID actor() {
    return OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication())
        .userId();
  }
}
