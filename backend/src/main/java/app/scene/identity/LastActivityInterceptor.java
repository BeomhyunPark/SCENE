package app.scene.identity;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/**
 * Passes each authenticated operator API request to {@link LastActivityRecorder} (#955). Only an
 * {@link OperatorPrincipal} counts, so participant and public requests never touch the column.
 */
@Configuration(proxyBeanMethods = false)
class LastActivityInterceptor implements HandlerInterceptor, WebMvcConfigurer {

  private final LastActivityRecorder recorder;

  LastActivityInterceptor(LastActivityRecorder recorder) {
    this.recorder = recorder;
  }

  @Override
  public void addInterceptors(InterceptorRegistry registry) {
    registry.addInterceptor(this).addPathPatterns("/api/v1/operator/**");
  }

  @Override
  public boolean preHandle(
      HttpServletRequest request, HttpServletResponse response, Object handler) {
    Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
    if (authentication != null
        && authentication.getPrincipal() instanceof OperatorPrincipal principal) {
      recorder.touch(principal.userId());
    }
    return true;
  }
}
