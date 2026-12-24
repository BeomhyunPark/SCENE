package app.scene.identity;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import java.time.Clock;
import java.time.Duration;
import java.util.Set;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/**
 * The operator screen locks after {@code scene.operator.idle-lock} without use (#1406, 안전성 확보조치 기준
 * 제6조 ④). The sign-in itself stays; a Google sign-in again opens the screen.
 *
 * <p>Use is a sign-in, any change (POST, PUT, PATCH, DELETE: a check-in scan counts), or {@code
 * POST /api/v1/operator/activity} ({@link OperatorActivityController}), which the screen sends
 * while someone types or taps. Polling reads do not count, so a screen left open still locks. Once
 * the time has passed, every operator request but sign-in, sign-out, {@code /me} and this device's
 * push subscription answers 403 OPERATOR_LOCKED. Push stays as it was, so the phone keeps its
 * alerts. A session from before this existed starts its clock at its next request. Zero turns the
 * lock off.
 */
@Configuration(proxyBeanMethods = false)
public class OperatorIdleLock implements HandlerInterceptor, WebMvcConfigurer {

  static final String ACTIVE_AT = "scene.operator.activeAt";

  private static final Set<String> CHANGES = Set.of("POST", "PUT", "PATCH", "DELETE");

  private final Duration idle;
  private final Clock clock;

  OperatorIdleLock(@Value("${scene.operator.idle-lock:1h}") Duration idle, Clock clock) {
    this.idle = idle;
    this.clock = clock;
  }

  /** The clock starts again at each sign-in. */
  public void signedIn(HttpServletRequest request) {
    request.getSession().setAttribute(ACTIVE_AT, clock.millis());
  }

  @Override
  public void addInterceptors(InterceptorRegistry registry) {
    registry
        .addInterceptor(this)
        .addPathPatterns("/api/v1/operator/**")
        .excludePathPatterns(
            "/api/v1/operator/auth/**",
            "/api/v1/operator/me",
            "/api/v1/operator/push",
            "/api/v1/operator/push-subscription");
  }

  @Override
  public boolean preHandle(
      HttpServletRequest request, HttpServletResponse response, Object handler) {
    if (idle.isZero() || idle.isNegative()) {
      return true;
    }
    Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
    HttpSession session = request.getSession(false);
    if (session == null
        || authentication == null
        || !(authentication.getPrincipal() instanceof OperatorPrincipal)) {
      return true;
    }
    long now = clock.millis();
    if (session.getAttribute(ACTIVE_AT) instanceof Long activeAt
        && now - activeAt >= idle.toMillis()) {
      throw new SceneException(ErrorCode.OPERATOR_LOCKED);
    }
    if (session.getAttribute(ACTIVE_AT) == null || CHANGES.contains(request.getMethod())) {
      session.setAttribute(ACTIVE_AT, now);
    }
    return true;
  }
}
