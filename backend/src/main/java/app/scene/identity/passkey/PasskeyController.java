package app.scene.identity.passkey;

import app.scene.identity.OperatorPrincipal;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import java.time.Instant;
import java.util.Base64;
import java.util.List;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

/**
 * 운영자 패스키 (#1406). The operator's own keys and the session's passkey step. These routes are the
 * only operator routes besides sign-in and {@code /me} that a locked session reaches.
 */
@RestController
class PasskeyController {

  private final PasskeyService passkeys;

  PasskeyController(PasskeyService passkeys) {
    this.passkeys = passkeys;
  }

  record PasskeyView(String id, String label, Instant createdAt, Instant lastUsedAt) {}

  record PasskeyStateView(
      PasskeyState state, boolean required, long idleMinutes, List<PasskeyView> passkeys) {}

  @GetMapping("/api/v1/operator/passkeys")
  PasskeyStateView state(HttpServletRequest request) {
    OperatorPrincipal principal = principal();
    PasskeyState state =
        passkeys.required()
            ? passkeys.state(principal.userId(), request.getSession())
            : PasskeyState.OK;
    return new PasskeyStateView(
        state,
        passkeys.required(),
        passkeys.idleMinutes(),
        passkeys.list(principal.userId()).stream()
            .map(
                row ->
                    new PasskeyView(
                        Base64.getUrlEncoder().withoutPadding().encodeToString(row.credentialId()),
                        row.label(),
                        row.createdAt(),
                        row.lastUsedAt()))
            .toList());
  }

  @PostMapping("/api/v1/operator/passkeys/registration/options")
  ResponseEntity<String> registrationOptions(HttpServletRequest request) {
    OperatorPrincipal principal = principal();
    return json(
        passkeys.startRegistration(principal.userId(), principal.email(), request.getSession()));
  }

  @PostMapping("/api/v1/operator/passkeys/registration")
  PasskeyStateView register(@RequestBody JsonNode body, HttpServletRequest request) {
    OperatorPrincipal principal = principal();
    HttpSession session = request.getSession();
    JsonNode label = body.get("label");
    passkeys.finishRegistration(
        principal.userId(),
        credential(body),
        label == null || label.isNull() ? null : label.asString(),
        session);
    return state(request);
  }

  @PostMapping("/api/v1/operator/passkeys/confirmation/options")
  ResponseEntity<String> confirmOptions(HttpServletRequest request) {
    return json(passkeys.startConfirm(principal().userId(), request.getSession()));
  }

  @PostMapping("/api/v1/operator/passkeys/confirmation")
  PasskeyStateView confirm(@RequestBody JsonNode body, HttpServletRequest request) {
    passkeys.finishConfirm(principal().userId(), credential(body), request.getSession());
    return state(request);
  }

  @DeleteMapping("/api/v1/operator/passkeys/{passkeyId}")
  ResponseEntity<Void> delete(@PathVariable String passkeyId, HttpServletRequest request) {
    passkeys.delete(principal().userId(), passkeyId, request.getSession());
    return ResponseEntity.noContent().build();
  }

  private static String credential(JsonNode body) {
    JsonNode credential = body == null ? null : body.get("credential");
    if (credential == null || !credential.isObject()) {
      throw new app.scene.common.error.SceneException(
          app.scene.common.error.ErrorCode.PASSKEY_FAILED);
    }
    return credential.toString();
  }

  private static ResponseEntity<String> json(String body) {
    return ResponseEntity.ok().contentType(MediaType.APPLICATION_JSON).body(body);
  }

  private static OperatorPrincipal principal() {
    return OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication());
  }
}
