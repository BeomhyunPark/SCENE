package app.scene.identity;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import java.io.Serial;
import java.io.Serializable;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.userdetails.UserDetails;

/**
 * Authenticated operator bound to {@code users.id}. No password is stored. Credential format is
 * still open, and this type carries no role or permission. {@code email} is the verified session
 * address used to match an invitation. {@link GoogleSignInHandler} sets it from Google's verified
 * email (DEC-069); {@link DevLoginController} sets it only on the {@code local} and {@code test}
 * profiles. {@code /me} returns it so the operator menu shows the signed-in account (#606).
 */
public final class OperatorPrincipal implements UserDetails, Serializable {

  @Serial private static final long serialVersionUID = 1L;

  private final UUID userId;
  private final String displayName;
  private final String email;

  public OperatorPrincipal(UUID userId, String displayName, String email) {
    this.userId = userId;
    this.displayName = displayName;
    this.email = email;
  }

  /** The operator chain's principal. Anything else is signed out. Login is unchanged. */
  public static OperatorPrincipal require(Authentication authentication) {
    if (authentication == null
        || !(authentication.getPrincipal() instanceof OperatorPrincipal principal)) {
      throw new SceneException(ErrorCode.AUTHENTICATION_REQUIRED);
    }
    return principal;
  }

  public UUID userId() {
    return userId;
  }

  public String displayName() {
    return displayName;
  }

  /**
   * Verified invitation address for this session, or null when the session has none. A client
   * cannot set this except through Google sign-in or development login.
   */
  public String email() {
    return email;
  }

  @Override
  public Collection<? extends GrantedAuthority> getAuthorities() {
    return List.of();
  }

  @Override
  public String getPassword() {
    return null;
  }

  @Override
  public String getUsername() {
    return userId.toString();
  }
}
