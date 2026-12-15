package app.scene.event.participant.kakao;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.event.participant.KakaoEvent;
import app.scene.event.participant.ParticipantSessionCookie;
import app.scene.event.participant.ParticipantSessionService;
import jakarta.servlet.http.HttpServletRequest;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Kakao start and callback for participants (DEC-121 §6). Page moves, not JSON: every answer is a
 * {@code 302} with a path on this site, and {@code Cache-Control: no-store}. The chooser after a
 * start without an event (#1240) reads and enters with JSON.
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

  /** "카카오로 들어가기" without an event (#1240): the landing and {@code /participate}. */
  @GetMapping("/api/v1/public/kakao")
  ResponseEntity<Void> startMine(HttpServletRequest request) {
    ParticipantKakaoService.Start start = kakao.startMine(request.getRemoteAddr());
    ResponseEntity.BodyBuilder response =
        ResponseEntity.status(HttpStatus.FOUND)
            .location(start.location())
            .cacheControl(CacheControl.noStore());
    if (start.stateCookie() != null) {
      response.header(HttpHeaders.SET_COOKIE, cookies.state(start.stateCookie()));
    }
    return response.build();
  }

  /** One event of the chooser. */
  record PickedEvent(UUID eventId, String name, LocalDate startDate, LocalDate endDate) {}

  /** The chooser's events (#1240). {@code 401} when the pick cookie is missing or past. */
  @GetMapping("/api/v1/public/kakao/events")
  ResponseEntity<List<PickedEvent>> events(HttpServletRequest request) {
    List<KakaoEvent> found =
        kakao
            .picked(KakaoCookies.read(request, KakaoCookies.PICK))
            .orElseThrow(() -> new SceneException(ErrorCode.AUTHENTICATION_REQUIRED));
    return ResponseEntity.ok()
        .cacheControl(CacheControl.noStore())
        .body(
            found.stream()
                .map(
                    event ->
                        new PickedEvent(
                            event.eventId(), event.name(), event.startDate(), event.endDate()))
                .toList());
  }

  /** Where the chooser goes next. */
  record Entered(String location) {}

  /**
   * Opens a session in one of the chooser's events (#1240). {@code 401} without a live pick, {@code
   * 404} for an event that is not one of them.
   */
  @PostMapping("/api/v1/public/kakao/events/{eventId}")
  ResponseEntity<Entered> enter(@PathVariable UUID eventId, HttpServletRequest request) {
    String pick = KakaoCookies.read(request, KakaoCookies.PICK);
    if (kakao.picked(pick).isEmpty()) {
      throw new SceneException(ErrorCode.AUTHENTICATION_REQUIRED);
    }
    ParticipantSessionService.Issued session =
        kakao
            .enterPicked(pick, eventId)
            .orElseThrow(() -> new SceneException(ErrorCode.RESOURCE_NOT_FOUND));
    return ResponseEntity.ok()
        .cacheControl(CacheControl.noStore())
        .header(HttpHeaders.SET_COOKIE, sessionCookie.setCookie(session))
        .body(new Entered("/participate/" + eventId));
  }

  @GetMapping("/api/v1/public/kakao/callback")
  ResponseEntity<Void> callback(
      @RequestParam(required = false) String code,
      @RequestParam(required = false) String state,
      @RequestParam(required = false) String error,
      HttpServletRequest request) {
    String stateCookie = KakaoCookies.read(request, KakaoCookies.STATE);
    if (ParticipantKakaoService.isMine(stateCookie)) {
      ParticipantKakaoService.Mine mine = kakao.callbackMine(stateCookie, state, code, error);
      ResponseEntity.BodyBuilder response =
          ResponseEntity.status(HttpStatus.FOUND)
              .location(mine.location())
              .cacheControl(CacheControl.noStore())
              .header(HttpHeaders.SET_COOKIE, cookies.clearState());
      if (mine.session() != null) {
        response.header(HttpHeaders.SET_COOKIE, sessionCookie.setCookie(mine.session()));
      }
      if (mine.pick() != null) {
        response.header(HttpHeaders.SET_COOKIE, cookies.pick(mine.pick()));
      }
      return response.build();
    }
    ParticipantKakaoService.Outcome outcome = kakao.callback(stateCookie, state, code, error);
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
