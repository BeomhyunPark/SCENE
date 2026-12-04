package app.scene.identity;

import java.util.UUID;

/**
 * Operator self view. Space and event roles stay on their own APIs. {@code email} is the session's
 * verified address (Google, or development login), or null when the session has none, so the
 * operator menu can show which account is signed in (#606).
 */
public record OperatorView(UUID userId, String displayName, String email) {

  static OperatorView of(OperatorPrincipal principal) {
    return new OperatorView(principal.userId(), principal.displayName(), principal.email());
  }
}
