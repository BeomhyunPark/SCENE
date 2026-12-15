package app.scene.event.participant.kakao;

import app.scene.event.participant.ParticipantSessionCookie;
import jakarta.servlet.http.HttpServletRequest;
import java.util.UUID;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * "한 명 더 신청하기" (DEC-130 §7). Participant session cookie only; {@code participantId} is not read.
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

  public record ApplyBody(UUID formId, boolean kakao) {}

  /** {@code 200 { formId, kakao }}; a Kakao session also gets the {@code SCENE_KAKAO} ticket. */
  @PostMapping("/api/v1/participant/people/apply")
  ResponseEntity<ApplyBody> apply(HttpServletRequest request) {
    ParticipantPeopleService.Apply apply =
        people.applyAnother(sessionCookie.requireSession(request));
    ResponseEntity.BodyBuilder response = ResponseEntity.ok();
    if (apply.ticket() != null) {
      response.header(HttpHeaders.SET_COOKIE, kakaoCookies.ticket(apply.ticket()));
    }
    return response.body(new ApplyBody(apply.formId(), apply.kakao()));
  }
}
