package app.scene.event.participant;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.security.SecurityProperties;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Component;

/**
 * Reads the participant session cookie. Participant paths that need a session resolve the signed-in
 * participant here. A missing cookie or one with no stored session is {@code
 * AUTHENTICATION_REQUIRED}. The operator session cookie is never read.
 */
@Component
public class ParticipantSessionCookie {

  /** The query parameter that picks a family member on a participant path (DEC-130 §5). */
  public static final String TARGET_PARAM = "participantId";

  private final ParticipantSessionService sessions;
  private final ParticipantFamily family;
  private final SecurityProperties security;

  public ParticipantSessionCookie(
      ParticipantSessionService sessions, ParticipantFamily family, SecurityProperties security) {
    this.sessions = sessions;
    this.family = family;
    this.security = security;
  }

  static final String COOKIE_PATH = "/api/v1/participant";

  /**
   * The {@code Set-Cookie} value for an issued session (DEC-067, DEC-078 §3). {@code Max-Age} keeps
   * the cookie after the browser closes, until the server-side end of the session.
   */
  public String setCookie(ParticipantSessionService.Issued issued) {
    return cookie(issued.token(), issued.maxAge());
  }

  /** Removes the cookie with the same attributes ({@code Max-Age=0}). */
  public String clearCookie() {
    return cookie("", java.time.Duration.ZERO);
  }

  private String cookie(String value, java.time.Duration maxAge) {
    return ResponseCookie.from(security.session().participantCookieName(), value)
        .httpOnly(true)
        .secure(true)
        .sameSite(security.session().sameSite())
        .path(COOKIE_PATH)
        .maxAge(maxAge)
        .build()
        .toString();
  }

  /**
   * The person a participant path reads: the signed-in participant, or with {@code ?participantId=}
   * a member of the session's family (DEC-130 §5, {@link ParticipantFamily#target}). No cookie is
   * 401; an id the session does not cover is 404; a malformed id is 400.
   */
  public ParticipantSelf require(HttpServletRequest request) {
    ParticipantSelf self = requireSession(request);
    String target = request.getParameter(TARGET_PARAM);
    if (target == null) {
      return self;
    }
    UUID targetId;
    try {
      targetId = UUID.fromString(target);
    } catch (IllegalArgumentException exception) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", TARGET_PARAM));
    }
    return family.target(self, targetId);
  }

  /** The session's own participant, or 401. The {@code participantId} parameter is not read. */
  public ParticipantSelf requireSession(HttpServletRequest request) {
    return sessions
        .current(token(request))
        .orElseThrow(() -> new SceneException(ErrorCode.AUTHENTICATION_REQUIRED));
  }

  /** The raw cookie value, or null. */
  public String token(HttpServletRequest request) {
    Cookie[] cookies = request.getCookies();
    if (cookies == null) {
      return null;
    }
    String name = security.session().participantCookieName();
    for (Cookie cookie : cookies) {
      if (name.equals(cookie.getName())) {
        return cookie.getValue();
      }
    }
    return null;
  }
}
