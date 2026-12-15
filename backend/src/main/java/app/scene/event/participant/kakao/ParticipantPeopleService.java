package app.scene.event.participant.kakao;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.event.form.FormRepository;
import app.scene.event.form.FormRow;
import app.scene.event.form.RegistrationWindow;
import app.scene.event.lifecycle.EventLocation;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.participant.Digests;
import app.scene.event.participant.ParticipantIdentity;
import app.scene.event.participant.ParticipantRepository;
import app.scene.event.participant.ParticipantSelf;
import app.scene.event.participant.ParticipantSessionRepository;
import app.scene.event.participant.ParticipantSessionService;
import java.time.Clock;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;

/**
 * The people one signed-in guardian can see and add (DEC-130). A Kakao session sees every person of
 * the event linked to the same Kakao account with a {@code SUBMITTED} application, and can switch
 * to one of them: the Kakao sign-in already proved the account. A session opened with name, phone
 * and birth date sees only its own person, because the birth date was only proved for that one; the
 * guardian signs in again with the other person's name and birth date. Names of other people never
 * leave before that check. "한 명 더 신청하기" gives a Kakao session a fresh ticket for the apply form, so
 * the next person is applied for with the same account.
 */
@Service
public class ParticipantPeopleService {

  private final EventRepository events;
  private final FormRepository forms;
  private final ParticipantRepository participants;
  private final ParticipantSessionService sessions;
  private final ParticipantSessionRepository sessionRows;
  private final KakaoParticipantStore store;
  private final Clock clock;

  public ParticipantPeopleService(
      EventRepository events,
      FormRepository forms,
      ParticipantRepository participants,
      ParticipantSessionService sessions,
      ParticipantSessionRepository sessionRows,
      KakaoParticipantStore store,
      Clock clock) {
    this.events = events;
    this.forms = forms;
    this.participants = participants;
    this.sessions = sessions;
    this.sessionRows = sessionRows;
    this.store = store;
    this.clock = clock;
  }

  /** One person the guardian can switch to. The phone and the Kakao number stay off this body. */
  public record Person(UUID participantId, String name) {}

  /**
   * {@code people} includes the signed-in person, oldest first. {@code kakao} says how the session
   * was proved. {@code applyFormId} is the event's form while it takes applications now, else null.
   */
  public record People(List<Person> people, boolean kakao, UUID applyFormId) {}

  /** The answer of "한 명 더 신청하기": the form, and whether a Kakao ticket was set. */
  public record Apply(UUID formId, boolean kakao, String ticket) {}

  public People people(ParticipantSelf self) {
    ParticipantIdentity me = identity(self);
    List<Person> people = new ArrayList<>();
    for (ParticipantIdentity person : household(self, me)) {
      people.add(new Person(person.id(), person.name()));
    }
    return new People(people, me.kakaoUserId() != null, applyFormId(self).orElse(null));
  }

  /**
   * Opens a session for another person of the same Kakao account and ends the current one. The
   * signed-in person is a no-op ({@code null}). Anyone else is {@code 404}.
   */
  @Transactional
  public ParticipantSessionService.Issued switchTo(
      ParticipantSelf self, String currentToken, JsonNode body) {
    UUID target = participantId(body);
    if (target.equals(self.participantId())) {
      return null;
    }
    ParticipantIdentity me = identity(self);
    boolean known = false;
    for (ParticipantIdentity person : household(self, me)) {
      known |= person.id().equals(target);
    }
    if (!known) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    ParticipantSessionService.Issued issued = sessions.open(self.spaceId(), self.eventId(), target);
    if (currentToken != null && !currentToken.isBlank()) {
      sessionRows.deleteByTokenHash(Digests.sha256Hex(currentToken));
    }
    return issued;
  }

  /**
   * "한 명 더 신청하기". {@code 409 FORM_CLOSED} unless the form takes applications now. A Kakao session
   * gets a ticket (the caller sets {@code SCENE_KAKAO}); the session itself stays.
   */
  public Apply applyAnother(ParticipantSelf self) {
    UUID formId = applyFormId(self).orElseThrow(() -> new SceneException(ErrorCode.FORM_CLOSED));
    ParticipantIdentity me = identity(self);
    if (me.kakaoUserId() == null) {
      return new Apply(formId, false, null);
    }
    return new Apply(formId, true, store.issueTicket(self.eventId(), me.kakaoUserId()));
  }

  private ParticipantIdentity identity(ParticipantSelf self) {
    return participants
        .findById(self.spaceId(), self.eventId(), self.participantId())
        .orElseThrow(() -> new SceneException(ErrorCode.AUTHENTICATION_REQUIRED));
  }

  /** The Kakao account's people with a current application, or only the signed-in person. */
  private List<ParticipantIdentity> household(ParticipantSelf self, ParticipantIdentity me) {
    if (me.kakaoUserId() == null) {
      return List.of(me);
    }
    List<ParticipantIdentity> people = new ArrayList<>();
    for (ParticipantIdentity person :
        participants.findByKakaoUserId(self.spaceId(), self.eventId(), me.kakaoUserId())) {
      if (person.applicationId() != null || person.id().equals(me.id())) {
        people.add(person);
      }
    }
    return people;
  }

  private Optional<UUID> applyFormId(ParticipantSelf self) {
    Optional<EventLocation> location = events.findLocation(self.eventId());
    if (location.isEmpty()) {
      return Optional.empty();
    }
    return forms
        .findByEvent(self.spaceId(), self.eventId())
        .filter(
            (FormRow form) ->
                RegistrationWindow.state(form, location.get(), clock.instant())
                    == RegistrationWindow.State.OPEN)
        .map(FormRow::id);
  }

  /** The body is {@code { participantId }} and nothing else. */
  private static UUID participantId(JsonNode body) {
    if (body == null || !body.isObject()) {
      throw field();
    }
    for (String key : body.propertyNames()) {
      if (!"participantId".equals(key)) {
        throw field();
      }
    }
    JsonNode value = body.get("participantId");
    if (value == null || !value.isString()) {
      throw field();
    }
    try {
      return UUID.fromString(value.asString());
    } catch (IllegalArgumentException exception) {
      throw field();
    }
  }

  private static SceneException field() {
    return new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "participantId"));
  }
}
