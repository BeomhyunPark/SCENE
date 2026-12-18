package app.scene.event.team;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.event.team.mapper.TeamMapper;
import app.scene.identity.OperatorPrincipal;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.util.List;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/**
 * 팀 (#1273): what a team STAFF may open of an event, whatever permissions they hold. How the event
 * is being prepared stays with the 준비팀, so a team reaches its own tasks, the schedule, the notices
 * and its own notifications, and every other event route answers 403 before the controller runs.
 * The task routes narrow further to the team's own tasks ({@link TeamScope}). Everyone not in a
 * team passes untouched.
 */
@Configuration(proxyBeanMethods = false)
class TeamMemberGuard implements HandlerInterceptor, WebMvcConfigurer {

  private static final Pattern EVENT_ROUTE =
      Pattern.compile("^/api/v1/operator/events/([0-9a-fA-F-]{36})(/.*)?$");

  /** Any method: each route still checks its own permission. */
  private static final List<Pattern> OPEN =
      List.of(
          Pattern.compile("^/tasks(/.*)?$"),
          Pattern.compile("^/notices(/.*)?$"),
          Pattern.compile("^/notifications(/.*)?$"),
          Pattern.compile("^/notification-settings(/.*)?$"));

  /** Reading only. */
  private static final List<Pattern> READ =
      List.of(
          Pattern.compile("^$"),
          Pattern.compile("^/teams$"),
          Pattern.compile("^/schedule$"),
          Pattern.compile("^/next-steps$"),
          Pattern.compile("^/updates$"),
          Pattern.compile("^/operators$"));

  private final TeamMapper teams;

  TeamMemberGuard(TeamMapper teams) {
    this.teams = teams;
  }

  @Override
  public void addInterceptors(InterceptorRegistry registry) {
    registry.addInterceptor(this).addPathPatterns("/api/v1/operator/events/**");
  }

  @Override
  public boolean preHandle(
      HttpServletRequest request, HttpServletResponse response, Object handler) {
    Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
    if (authentication == null
        || !(authentication.getPrincipal() instanceof OperatorPrincipal principal)) {
      return true;
    }
    Matcher route = EVENT_ROUTE.matcher(request.getRequestURI());
    if (!route.matches()) {
      return true;
    }
    UUID eventId;
    try {
      eventId = UUID.fromString(route.group(1));
    } catch (IllegalArgumentException exception) {
      return true;
    }
    String rest = route.group(2) == null ? "" : route.group(2);
    // What a team may open is open to everyone, so only the other routes read the team.
    if (allowed(rest, request.getMethod(), principal.userId())
        || teams.findMemberTeamByEvent(eventId, principal.userId()) == null) {
      return true;
    }
    throw new SceneException(ErrorCode.FORBIDDEN);
  }

  static boolean allowed(String rest, String method, UUID self) {
    for (Pattern open : OPEN) {
      if (open.matcher(rest).matches()) {
        return true;
      }
    }
    if (!"GET".equals(method)) {
      return false;
    }
    for (Pattern read : READ) {
      if (read.matcher(rest).matches()) {
        return true;
      }
    }
    String me = "/operators/" + self;
    return rest.equalsIgnoreCase(me) || rest.equalsIgnoreCase(me + "/permissions");
  }
}
