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
 * 팀 (#1273): what a STAFF outside the 준비팀 may open of an event, whatever permissions they hold. How
 * the event is being prepared stays with the 준비팀. A STAFF in 미배정 reaches the event's name,
 * themselves and their own notifications ({@link #BASE}); a team STAFF also their own tasks, the
 * schedule and the notices shared with them ({@link #TEAM}), narrowed further to the team's own
 * tasks by {@link TeamScope}. Every other event route answers 403 before the controller runs. The
 * 준비팀 passes untouched.
 */
@Configuration(proxyBeanMethods = false)
class TeamMemberGuard implements HandlerInterceptor, WebMvcConfigurer {

  private static final Pattern EVENT_ROUTE =
      Pattern.compile("^/api/v1/operator/events/([0-9a-fA-F-]{36})(/.*)?$");

  /** Open to everyone, so these skip the read: their own notifications, any method. */
  private static final List<Pattern> BASE =
      List.of(
          Pattern.compile("^/notifications(/.*)?$"),
          Pattern.compile("^/notification-settings(/.*)?$"));

  /** Open to everyone too, reading only: the event itself and the version counters. */
  private static final List<Pattern> BASE_READ =
      List.of(Pattern.compile("^$"), Pattern.compile("^/updates$"));

  /** A team's own work, any method: each route still checks its own permission. */
  private static final List<Pattern> TEAM =
      List.of(
          Pattern.compile("^/tasks(/.*)?$"),
          // AI에게 묻기 (DEC-193): it reads for a team STAFF only what the rest of this list opens.
          Pattern.compile("^/ask(/.*)?$"));

  /** A team's reading. */
  private static final List<Pattern> TEAM_READ =
      List.of(
          Pattern.compile("^/teams$"),
          Pattern.compile("^/schedule$"),
          // 큐시트 (DEC-177) of an item shared with the team (CueSheetService), never a write.
          Pattern.compile("^/schedule/items/[0-9a-fA-F-]{36}/cues$"),
          // 집회장 큰 화면 (DEC-186) of the same items, and its design.
          Pattern.compile("^/schedule/items/[0-9a-fA-F-]{36}/hall-screen$"),
          Pattern.compile("^/designs/hall-screen$"),
          Pattern.compile("^/next-steps$"),
          Pattern.compile("^/operators$"),
          // The notices the 준비팀 shared with the team (NoticeService), never a write.
          Pattern.compile("^/notices(/.*)?$"));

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
    String method = request.getMethod();
    // What everyone may open skips the read.
    if (base(rest, method, principal.userId())) {
      return true;
    }
    PlacementRow placement = teams.findPlacementByEvent(eventId, principal.userId());
    if (placement == null
        || placement.prepTeam()
        || (!placement.unassigned() && team(rest, method))) {
      return true;
    }
    throw new SceneException(ErrorCode.FORBIDDEN);
  }

  static boolean base(String rest, String method, UUID self) {
    if (matches(BASE, rest)) {
      return true;
    }
    if (!"GET".equals(method)) {
      return false;
    }
    String me = "/operators/" + self;
    return matches(BASE_READ, rest)
        || rest.equalsIgnoreCase(me)
        || rest.equalsIgnoreCase(me + "/permissions");
  }

  static boolean team(String rest, String method) {
    return matches(TEAM, rest) || ("GET".equals(method) && matches(TEAM_READ, rest));
  }

  private static boolean matches(List<Pattern> patterns, String rest) {
    for (Pattern pattern : patterns) {
      if (pattern.matcher(rest).matches()) {
        return true;
      }
    }
    return false;
  }
}
