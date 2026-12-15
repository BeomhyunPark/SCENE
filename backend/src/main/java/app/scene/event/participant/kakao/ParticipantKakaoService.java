package app.scene.event.participant.kakao;

import app.scene.event.form.FormRepository;
import app.scene.event.form.FormRow;
import app.scene.event.form.RegistrationWindow;
import app.scene.event.lifecycle.EventLocation;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.participant.ParticipantGuard;
import app.scene.event.participant.ParticipantIdentity;
import app.scene.event.participant.ParticipantRepository;
import app.scene.event.participant.ParticipantSessionService;
import app.scene.identity.kakao.KakaoOidc;
import app.scene.identity.kakao.KakaoSignInFailed;
import java.net.URI;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Participant Kakao sign-in (DEC-121 §2·§6). The start sends the browser to Kakao with a fresh
 * {@code state} and {@code nonce}. The callback trades the code for the verified member number and
 * then: a participant of this event with a {@code SUBMITTED} application gets a session and the
 * home (with {@code ?choose=1} when the account holds several such people, DEC-130); otherwise,
 * while applications are taken, a ticket and the apply form; otherwise the sign-in screen with
 * {@code kakao=not_found}. Every failure is {@code kakao=failed}, with one short kind in the log
 * and nothing of Kakao's answer.
 */
@Service
public class ParticipantKakaoService {

  private static final Logger log = LoggerFactory.getLogger(ParticipantKakaoService.class);

  private final KakaoOidc kakao;
  private final KakaoParticipantStore store;
  private final EventRepository events;
  private final FormRepository forms;
  private final ParticipantRepository participants;
  private final ParticipantSessionService sessions;
  private final ParticipantGuard guard;
  private final Clock clock;

  public ParticipantKakaoService(
      KakaoOidc kakao,
      KakaoParticipantStore store,
      EventRepository events,
      FormRepository forms,
      ParticipantRepository participants,
      ParticipantSessionService sessions,
      ParticipantGuard guard,
      Clock clock) {
    this.kakao = kakao;
    this.store = store;
    this.events = events;
    this.forms = forms;
    this.participants = participants;
    this.sessions = sessions;
    this.guard = guard;
    this.clock = clock;
  }

  /** Where the start sends the browser, and the state cookie value when it goes to Kakao. */
  public record Start(URI location, String stateCookie) {}

  /**
   * Where the callback sends the browser, with the cookies it sets: a participant session, or a
   * ticket for the apply form.
   */
  public record Outcome(URI location, ParticipantSessionService.Issued session, String ticket) {}

  public Start start(UUID eventId, String address) {
    if (events.findLocation(eventId).isEmpty() || !guard.kakaoStarted(eventId, address)) {
      return new Start(signIn(eventId, "failed"), null);
    }
    if (!kakao.available()) {
      return new Start(signIn(eventId, "unavailable"), null);
    }
    String state = store.startFlow(eventId);
    String nonce = store.flow(state).orElseThrow().nonce();
    return new Start(kakao.authorizationUri(state, nonce), eventId + "." + state);
  }

  @Transactional
  public Outcome callback(String stateCookie, String state, String code, String error) {
    UUID cookieEvent = eventOf(stateCookie);
    String cookieState = stateOf(stateCookie);
    if (cookieEvent == null || state == null || !state.equals(cookieState)) {
      log.warn("kakao sign-in failed: state");
      return new Outcome(signIn(cookieEvent, "failed"), null, null);
    }
    Optional<KakaoParticipantStore.Flow> taken = store.takeFlow(state);
    if (taken.isEmpty() || !taken.get().eventId().equals(cookieEvent)) {
      log.warn("kakao sign-in failed: state");
      return new Outcome(signIn(cookieEvent, "failed"), null, null);
    }
    UUID eventId = cookieEvent;
    if (error != null) {
      return new Outcome(
          signIn(eventId, "access_denied".equals(error) ? "cancelled" : "failed"), null, null);
    }
    String memberNumber;
    try {
      memberNumber = kakao.memberNumber(code, taken.get().nonce());
    } catch (KakaoSignInFailed failed) {
      log.warn("kakao sign-in failed: {}", failed.getMessage());
      return new Outcome(signIn(eventId, "failed"), null, null);
    }
    Optional<EventLocation> location = events.findLocation(eventId);
    if (location.isEmpty()) {
      return new Outcome(signIn(eventId, "failed"), null, null);
    }
    UUID spaceId = location.get().spaceId();
    // DEC-130: one Kakao account may hold several people. With more than one, the session opens
    // for the oldest and the screen asks who to show (`?choose=1`); with one, nothing changes.
    List<ParticipantIdentity> people = new ArrayList<>();
    for (ParticipantIdentity person :
        participants.findByKakaoUserId(spaceId, eventId, memberNumber)) {
      if (person.applicationId() != null) {
        people.add(person);
      }
    }
    if (!people.isEmpty()) {
      ParticipantSessionService.Issued session =
          sessions.open(spaceId, eventId, people.get(0).id());
      String home = "/participate/" + eventId + (people.size() > 1 ? "?choose=1" : "");
      return new Outcome(URI.create(home), session, null);
    }
    Optional<UUID> formId = applyForm(location.get());
    if (formId.isEmpty()) {
      return new Outcome(signIn(eventId, "not_found"), null, null);
    }
    String ticket = store.issueTicket(eventId, memberNumber);
    return new Outcome(
        URI.create("/apply/" + eventId + "/" + formId.get() + "?kakao=1"), null, ticket);
  }

  /** The same choice as the short address (DEC-096 §5): taking applications or about to. */
  private Optional<UUID> applyForm(EventLocation event) {
    Instant now = clock.instant();
    if (RegistrationWindow.eventClosed(event, now)) {
      return Optional.empty();
    }
    return forms
        .findByEvent(event.spaceId(), event.id())
        .filter(form -> RegistrationWindow.state(form, now) != RegistrationWindow.State.CLOSED)
        .map(FormRow::id);
  }

  private static URI signIn(UUID eventId, String kakao) {
    return URI.create(
        (eventId == null ? "/participate" : "/participate/" + eventId) + "?kakao=" + kakao);
  }

  private static UUID eventOf(String cookie) {
    if (cookie == null) {
      return null;
    }
    int dot = cookie.indexOf('.');
    if (dot <= 0) {
      return null;
    }
    try {
      return UUID.fromString(cookie.substring(0, dot));
    } catch (IllegalArgumentException exception) {
      return null;
    }
  }

  private static String stateOf(String cookie) {
    int dot = cookie == null ? -1 : cookie.indexOf('.');
    return dot < 0 ? null : cookie.substring(dot + 1);
  }
}
