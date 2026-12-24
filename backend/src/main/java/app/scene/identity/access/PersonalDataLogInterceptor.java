package app.scene.identity.access;

import app.scene.identity.OperatorPrincipal;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.HandlerMapping;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/**
 * Writes one 개인정보 처리 기록 for each operator API request that an operator made (제8조). Only an {@link
 * OperatorPrincipal} counts. The route is the matched pattern, never the address itself (it may
 * hold a code or a token), and the people are the path's participant, application and account ids.
 */
@Configuration(proxyBeanMethods = false)
class PersonalDataLogInterceptor implements HandlerInterceptor, WebMvcConfigurer {

  /** Path variables that name a person. */
  static final List<String> SUBJECT_VARIABLES = List.of("participantId", "applicationId", "userId");

  private final PersonalDataLog log;

  PersonalDataLogInterceptor(PersonalDataLog log) {
    this.log = log;
  }

  @Override
  public void addInterceptors(InterceptorRegistry registry) {
    // Sign-in and sign-out are the 접속 기록 of operator_access_logs (#1396).
    // The screen's 쓰는 중 signal (#1406) touches nobody's information, and comes every few seconds.
    registry
        .addInterceptor(this)
        .addPathPatterns("/api/v1/operator/**")
        .excludePathPatterns("/api/v1/operator/auth/**", "/api/v1/operator/activity");
  }

  @Override
  public void afterCompletion(
      HttpServletRequest request, HttpServletResponse response, Object handler, Exception ex) {
    Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
    if (authentication == null
        || !(authentication.getPrincipal() instanceof OperatorPrincipal principal)) {
      return;
    }
    Object pattern = request.getAttribute(HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE);
    if (pattern == null) {
      return;
    }
    Map<String, String> variables = variables(request);
    String method = request.getMethod();
    boolean read =
        HttpMethod.GET.matches(method)
            || HttpMethod.HEAD.matches(method)
            || HttpMethod.OPTIONS.matches(method);
    log.request(
        principal.userId(),
        uuid(variables.get("spaceId")),
        uuid(variables.get("eventId")),
        route(method, pattern.toString()),
        read,
        response.getStatus(),
        subjects(variables, request.getAttribute(PersonalDataLog.SUBJECTS)),
        request);
  }

  static String route(String method, String pattern) {
    String route = method + " " + pattern;
    return route.length() <= 200 ? route : route.substring(0, 200);
  }

  static List<UUID> subjects(Map<String, String> variables) {
    return subjects(variables, null);
  }

  /** The path's people, then those the handler named ({@link PersonalDataLog#subjects}). */
  static List<UUID> subjects(Map<String, String> variables, Object named) {
    List<UUID> subjects = new ArrayList<>();
    for (String name : SUBJECT_VARIABLES) {
      UUID id = uuid(variables.get(name));
      if (id != null) {
        subjects.add(id);
      }
    }
    if (named instanceof List<?> list) {
      for (Object id : list) {
        if (id instanceof UUID uuid && !subjects.contains(uuid)) {
          subjects.add(uuid);
        }
      }
    }
    return subjects;
  }

  @SuppressWarnings("unchecked")
  private static Map<String, String> variables(HttpServletRequest request) {
    Object value = request.getAttribute(HandlerMapping.URI_TEMPLATE_VARIABLES_ATTRIBUTE);
    return value instanceof Map<?, ?> map ? (Map<String, String>) map : Map.of();
  }

  static UUID uuid(String value) {
    if (value == null) {
      return null;
    }
    try {
      return UUID.fromString(value);
    } catch (IllegalArgumentException e) {
      return null;
    }
  }
}
