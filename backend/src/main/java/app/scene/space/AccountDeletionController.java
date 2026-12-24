package app.scene.space;

import app.scene.identity.OperatorPrincipal;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

/** An operator deleting their own account (#1394, api.md "계정 삭제"). */
@RestController
class AccountDeletionController {

  private final AccountDeletion deletion;

  AccountDeletionController(AccountDeletion deletion) {
    this.deletion = deletion;
  }

  /** What deleting would take with it, and what has to be done first. */
  @GetMapping("/api/v1/operator/me/deletion")
  ResponseEntity<AccountDeletion.Plan> plan() {
    return ResponseEntity.ok()
        .cacheControl(CacheControl.noStore())
        .body(deletion.plan(principal().userId()));
  }

  /** Deletes the account and signs out. 409 {@code CONFLICT} with {@code blocks} when it cannot. */
  @PostMapping("/api/v1/operator/me/delete")
  ResponseEntity<Void> delete(HttpServletRequest request) {
    OperatorPrincipal me = principal();
    deletion.delete(me.userId(), me.userId());
    HttpSession session = request.getSession(false);
    if (session != null) {
      session.invalidate();
    }
    SecurityContextHolder.clearContext();
    return ResponseEntity.noContent().build();
  }

  private static OperatorPrincipal principal() {
    return OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication());
  }
}
