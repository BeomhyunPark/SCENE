package app.scene.identity;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.identity.access.AccessLog;
import app.scene.identity.access.KnownDevices;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import java.util.Locale;
import org.springframework.context.annotation.Profile;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/**
 * Development login. The route exists only on the {@code local} and {@code test} profiles. There is
 * no property that turns it on. Outside those profiles the verified email comes only from Google
 * sign-in ({@link GoogleSignInHandler}).
 */
@Profile({"local", "test"})
@RestController
public class DevLoginController {

  private final OperatorAccountRepository accounts;
  private final AccessLog access;
  private final OperatorIdleLock idleLock;
  private final KnownDevices devices;
  private final SecurityContextRepository securityContexts =
      new HttpSessionSecurityContextRepository();

  public DevLoginController(
      OperatorAccountRepository accounts,
      AccessLog access,
      OperatorIdleLock idleLock,
      KnownDevices devices) {
    this.accounts = accounts;
    this.access = access;
    this.idleLock = idleLock;
    this.devices = devices;
  }

  @PostMapping("/api/v1/operator/auth/login")
  OperatorView login(
      @Valid @RequestBody OperatorLoginRequest body,
      HttpServletRequest request,
      HttpServletResponse response) {
    OperatorAccount account =
        accounts
            .findById(body.userId())
            .orElseThrow(() -> new SceneException(ErrorCode.AUTHENTICATION_REQUIRED));
    request.getSession();
    request.changeSessionId();
    OperatorPrincipal principal =
        new OperatorPrincipal(account.id(), account.displayName(), sessionEmail(body.email()));
    Authentication authentication =
        UsernamePasswordAuthenticationToken.authenticated(
            principal, null, principal.getAuthorities());
    SecurityContext context = SecurityContextHolder.createEmptyContext();
    context.setAuthentication(authentication);
    SecurityContextHolder.setContext(context);
    securityContexts.saveContext(context, request, response);
    idleLock.signedIn(request);
    devices.signedIn(principal.userId(), principal.email(), request, response);
    access.signedIn(principal.userId(), request);
    return OperatorView.of(principal);
  }

  /** Blank becomes absent. The value is not logged. */
  private static String sessionEmail(String raw) {
    if (raw == null) {
      return null;
    }
    String email = raw.trim().toLowerCase(Locale.ROOT);
    return email.isEmpty() ? null : email;
  }
}
