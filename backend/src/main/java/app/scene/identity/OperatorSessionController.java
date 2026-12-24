package app.scene.identity;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.security.SecurityProperties;
import app.scene.identity.access.AccessLog;
import app.scene.identity.access.KnownDevices;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/**
 * Operator session read and logout. These exist on every profile. Development login is {@link
 * DevLoginController}.
 */
@RestController
public class OperatorSessionController {

  private final SecurityProperties security;
  private final AccessLog access;
  private final KnownDevices devices;

  OperatorSessionController(SecurityProperties security, AccessLog access, KnownDevices devices) {
    this.security = security;
    this.access = access;
    this.devices = devices;
  }

  @GetMapping("/api/v1/operator/me")
  OperatorView me() {
    Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
    if (authentication == null
        || !(authentication.getPrincipal() instanceof OperatorPrincipal principal)) {
      throw new SceneException(ErrorCode.AUTHENTICATION_REQUIRED);
    }
    return OperatorView.of(principal);
  }

  /**
   * 다른 기기 모두 로그아웃 (DEC-161): ends every other session of this operator, forgets the other browsers
   * and removes their push subscriptions. This browser stays signed in. Not under {@code auth/**},
   * so a locked screen cannot do it.
   */
  @PostMapping("/api/v1/operator/sessions/sign-out-others")
  ResponseEntity<Void> signOutOthers(
      @Valid @RequestBody(required = false) SignOutOthersRequest body, HttpServletRequest request) {
    OperatorPrincipal principal =
        OperatorPrincipal.require(SecurityContextHolder.getContext().getAuthentication());
    HttpSession session = request.getSession(false);
    if (session == null) {
      throw new SceneException(ErrorCode.AUTHENTICATION_REQUIRED);
    }
    String keep = body == null ? null : body.keepEndpoint();
    devices.signOutOthers(principal.userId(), session.getId(), keep, request);
    access.signedOutOthers(principal.userId(), request);
    return ResponseEntity.noContent().build();
  }

  /** {@code keepEndpoint}: this browser's push subscription, kept; null when it has none. */
  record SignOutOthersRequest(@Size(max = 1024) String keepEndpoint) {}

  @PostMapping("/api/v1/operator/auth/logout")
  ResponseEntity<Void> logout(HttpServletRequest request) {
    // #1396: only a signed-in operator's logout is a sign-out; a repeated click has no account.
    Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
    if (authentication != null
        && authentication.getPrincipal() instanceof OperatorPrincipal principal) {
      access.signedOut(principal.userId(), request);
    }
    HttpSession session = request.getSession(false);
    if (session != null) {
      session.invalidate();
    }
    SecurityContextHolder.clearContext();
    // #537: the next Google sign-in shows the account chooser once.
    return ResponseEntity.noContent()
        .header(HttpHeaders.SET_COOKIE, AccountChoiceAfterLogout.markCookie(security))
        .build();
  }
}
