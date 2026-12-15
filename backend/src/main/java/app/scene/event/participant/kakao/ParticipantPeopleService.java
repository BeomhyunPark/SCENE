package app.scene.event.participant.kakao;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.event.form.FormRepository;
import app.scene.event.form.FormRow;
import app.scene.event.form.RegistrationWindow;
import app.scene.event.lifecycle.EventLocation;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.participant.ParticipantIdentity;
import app.scene.event.participant.ParticipantRepository;
import app.scene.event.participant.ParticipantSelf;
import java.time.Clock;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;

/**
 * "한 명 더 신청하기" (DEC-130 §7): a Kakao session gets a fresh ticket for the apply form, so the next
 * person is applied for with the same account. {@link Person} is one person of the family that
 * {@code GET /participant/home} lists (DEC-130 §5, {@code ParticipantHomeQueryMapper.findFamily}).
 */
@Service
public class ParticipantPeopleService {

  private final EventRepository events;
  private final FormRepository forms;
  private final ParticipantRepository participants;
  private final KakaoParticipantStore store;
  private final Clock clock;

  public ParticipantPeopleService(
      EventRepository events,
      FormRepository forms,
      ParticipantRepository participants,
      KakaoParticipantStore store,
      Clock clock) {
    this.events = events;
    this.forms = forms;
    this.participants = participants;
    this.store = store;
    this.clock = clock;
  }

  /** One person of the family. The phone and the Kakao number stay off this body. */
  public record Person(UUID participantId, String name) {}

  /** The answer of "한 명 더 신청하기": the form, and whether a Kakao ticket was set. */
  public record Apply(UUID formId, boolean kakao, String ticket) {}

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
}
