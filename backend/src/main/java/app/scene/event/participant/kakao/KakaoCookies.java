package app.scene.event.participant.kakao;

import app.scene.common.security.SecurityProperties;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import java.time.Duration;
import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Component;

/**
 * The Kakao cookies (DEC-121 §6). {@code SCENE_KAKAO_STATE} ties the return from Kakao to the
 * browser that started it ({@code {eventId}.{state}}, only sent to the callback). {@code
 * SCENE_KAKAO} points at a verified member number while the apply form is filled (only sent to
 * public paths). {@code SCENE_KAKAO_PICK} points at a verified member number choosing among its
 * events after a start without an event (#1240, only sent to the Kakao paths). All HttpOnly,
 * Secure, SameSite as the session cookies.
 */
@Component
public class KakaoCookies {

  public static final String STATE = "SCENE_KAKAO_STATE";
  public static final String TICKET = "SCENE_KAKAO";
  public static final String PICK = "SCENE_KAKAO_PICK";
  static final String STATE_PATH = "/api/v1/public/kakao";
  static final String TICKET_PATH = "/api/v1/public";

  private final SecurityProperties security;

  public KakaoCookies(SecurityProperties security) {
    this.security = security;
  }

  String state(String value) {
    return cookie(STATE, value, STATE_PATH, KakaoParticipantStore.FLOW_LIFETIME);
  }

  String clearState() {
    return cookie(STATE, "", STATE_PATH, Duration.ZERO);
  }

  String ticket(String value) {
    return cookie(TICKET, value, TICKET_PATH, KakaoParticipantStore.TICKET_LIFETIME);
  }

  String pick(String value) {
    return cookie(PICK, value, STATE_PATH, KakaoParticipantStore.PICK_LIFETIME);
  }

  public String clearTicket() {
    return cookie(TICKET, "", TICKET_PATH, Duration.ZERO);
  }

  public static String read(HttpServletRequest request, String name) {
    Cookie[] cookies = request.getCookies();
    if (cookies == null) {
      return null;
    }
    for (Cookie cookie : cookies) {
      if (name.equals(cookie.getName())) {
        return cookie.getValue();
      }
    }
    return null;
  }

  private String cookie(String name, String value, String path, Duration maxAge) {
    return ResponseCookie.from(name, value)
        .httpOnly(true)
        .secure(true)
        .sameSite(security.session().sameSite())
        .path(path)
        .maxAge(maxAge)
        .build()
        .toString();
  }
}
