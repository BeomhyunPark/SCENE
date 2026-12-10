package app.scene.event.participant.kakao;

import app.scene.event.participant.ParticipantSessionCookie;
import jakarta.servlet.http.HttpServletRequest;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Kakao start and callback for participants (DEC-120 §6). Page moves, not JSON: every answer is a
 * {@code 302} with a path on this site, and {@code Cache-Control: no-store}.
 */
@RestController
public class ParticipantKakaoController {

  private final ParticipantKakaoService kakao;
  private final KakaoCookies cookies;
  private final ParticipantSessionCookie sessionCookie;

  public ParticipantKakaoController(
      ParticipantKakaoService kakao, KakaoCookies cookies, ParticipantSessionCookie sessionCookie) {
    this.kakao = kakao;
    this.cookies = cookies;
    this.sessionCookie = sessionCookie;
  }

  @GetMapping("/api/v1/public/events/{eventId}/kakao")
  ResponseEntity<Void> start(@PathVariable UUID eventId, HttpServletRequest request) {
    ParticipantKakaoService.Start start = kakao.start(eventId, request.getRemoteAddr());
    ResponseEntity.BodyBuilder response =
        ResponseEntity.status(HttpStatus.FOUND)
            .location(start.location())
            .cacheControl(CacheControl.noStore());
    if (start.stateCookie() != null) {
      response.header(HttpHeaders.SET_COOKIE, cookies.state(start.stateCookie()));
    }
    return response.build();
  }

  @GetMapping("/api/v1/public/kakao/callback")
  ResponseEntity<Void> callback(
      @RequestParam(required = false) String code,
      @RequestParam(required = false) String state,
      @RequestParam(required = false) String error,
      HttpServletRequest request) {
    ParticipantKakaoService.Outcome outcome =
        kakao.callback(KakaoCookies.read(request, KakaoCookies.STATE), state, code, error);
    ResponseEntity.BodyBuilder response =
        ResponseEntity.status(HttpStatus.FOUND)
            .location(outcome.location())
            .cacheControl(CacheControl.noStore())
            .header(HttpHeaders.SET_COOKIE, cookies.clearState());
    if (outcome.session() != null) {
      response.header(HttpHeaders.SET_COOKIE, sessionCookie.setCookie(outcome.session()));
    }
    if (outcome.ticket() != null) {
      response.header(HttpHeaders.SET_COOKIE, cookies.ticket(outcome.ticket()));
    }
    return response.build();
  }
}
