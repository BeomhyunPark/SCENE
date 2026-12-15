package app.scene.event.participant.kakao;

import app.scene.event.participant.ParticipantSelf;
import app.scene.event.participant.ParticipantSessionCookie;
import app.scene.event.participant.ParticipantSessionService;
import jakarta.servlet.http.HttpServletRequest;
import java.util.UUID;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

/**
 * The people of one guardian (DEC-130): who to show, switching, and "한 명 더 신청하기". Participant
 * session cookie only.
 */
@RestController
public class ParticipantPeopleController {

  private final ParticipantPeopleService people;
  private final ParticipantSessionCookie sessionCookie;
  private final KakaoCookies kakaoCookies;

  public ParticipantPeopleController(
      ParticipantPeopleService people,
      ParticipantSessionCookie sessionCookie,
      KakaoCookies kakaoCookies) {
    this.people = people;
    this.sessionCookie = sessionCookie;
    this.kakaoCookies = kakaoCookies;
  }

  @GetMapping("/api/v1/participant/people")
  ParticipantPeopleService.People list(HttpServletRequest request) {
    return people.people(sessionCookie.require(request));
  }

  /** {@code 204}; a new session cookie when another person was picked. */
  @PostMapping("/api/v1/participant/people/switch")
  ResponseEntity<Void> switchTo(
      @RequestBody(required = false) JsonNode body, HttpServletRequest request) {
    ParticipantSelf self = sessionCookie.require(request);
    ParticipantSessionService.Issued issued =
        people.switchTo(self, sessionCookie.token(request), body);
    ResponseEntity.HeadersBuilder<?> response = ResponseEntity.noContent();
    if (issued != null) {
      response.header(HttpHeaders.SET_COOKIE, sessionCookie.setCookie(issued));
    }
    return response.build();
  }

  public record ApplyBody(UUID formId, boolean kakao) {}

  /** {@code 200 { formId, kakao }}; a Kakao session also gets the {@code SCENE_KAKAO} ticket. */
  @PostMapping("/api/v1/participant/people/apply")
  ResponseEntity<ApplyBody> apply(HttpServletRequest request) {
    ParticipantPeopleService.Apply apply = people.applyAnother(sessionCookie.require(request));
    ResponseEntity.BodyBuilder response = ResponseEntity.ok();
    if (apply.ticket() != null) {
      response.header(HttpHeaders.SET_COOKIE, kakaoCookies.ticket(apply.ticket()));
    }
    return response.body(new ApplyBody(apply.formId(), apply.kakao()));
  }
}
