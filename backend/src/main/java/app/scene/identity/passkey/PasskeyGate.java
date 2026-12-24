package app.scene.identity.passkey;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.identity.OperatorPrincipal;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.Ordered;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/**
 * Operator APIs answer {@code 403 PASSKEY_REQUIRED} until the session confirmed a passkey, and
 * again once 30 minutes passed without the operator's input (제6조 ②·④). A request whose {@code
 * X-Scene-Input} header says the operator just used the screen starts the 30 minutes again; a
 * screen that refreshes by itself does not, so a screen left open locks. Sign-in, {@code /me}, the
 * passkey routes and the push unsubscribe (logout) stay open.
 */
@Configuration(proxyBeanMethods = false)
@EnableConfigurationProperties(PasskeyProperties.class)
class PasskeyGate implements HandlerInterceptor, WebMvcConfigurer {

  static final String INPUT_HEADER = "X-Scene-Input";

  private final PasskeyService passkeys;

  PasskeyGate(PasskeyService passkeys) {
    this.passkeys = passkeys;
  }

  @Override
  public void addInterceptors(InterceptorRegistry registry) {
    registry
        .addInterceptor(this)
        .addPathPatterns("/api/v1/operator/**")
        .excludePathPatterns(
            "/api/v1/operator/auth/**",
            "/api/v1/operator/me",
            "/api/v1/operator/passkeys",
            "/api/v1/operator/passkeys/**",
            "/api/v1/operator/push-subscription")
        .order(Ordered.HIGHEST_PRECEDENCE);
  }

  @Override
  public boolean preHandle(
      HttpServletRequest request, HttpServletResponse response, Object handler) {
    if (!passkeys.required()) {
      return true;
    }
    Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
    if (authentication == null
        || !(authentication.getPrincipal() instanceof OperatorPrincipal principal)) {
      return true;
    }
    var session = request.getSession();
    if (passkeys.state(principal.userId(), session) != PasskeyState.OK) {
      throw new SceneException(ErrorCode.PASSKEY_REQUIRED);
    }
    if (request.getHeader(INPUT_HEADER) != null) {
      passkeys.input(session);
    }
    return true;
  }
}
