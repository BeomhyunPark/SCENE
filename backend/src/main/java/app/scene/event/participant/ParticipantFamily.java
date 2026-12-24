package app.scene.event.participant;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * The people one participant session covers (DEC-130 §5). A session of a participant linked to
 * Kakao covers every participant of the event linked to the same Kakao account with a {@code
 * SUBMITTED} application: the Kakao sign-in proved the account, and a guardian sees all the
 * children together. Only Kakao sign-in opens a session for a linked participant: setting a birth
 * date clears the link (DEC-121 §8), so a birth-date session never covers anyone else. A session
 * opened with name, phone and birth date covers only its own person, since the birth date was
 * proved for that one only.
 */
@Component
public class ParticipantFamily {

  private final ParticipantRepository participants;

  public ParticipantFamily(ParticipantRepository participants) {
    this.participants = participants;
  }

  /** Everyone the session covers, oldest first, the session's own person included. */
  public List<ParticipantIdentity> members(ParticipantSelf self) {
    ParticipantIdentity me =
        participants
            .findById(self.spaceId(), self.eventId(), self.participantId())
            .orElseThrow(() -> new SceneException(ErrorCode.AUTHENTICATION_REQUIRED));
    return members(self, me);
  }

  /**
   * The family member {@code targetId} as the signed-in person, so a participant path reads that
   * person's own data. The session's own id is the session itself. Anyone else (another Kakao
   * account, a sibling of a birth-date session, a withdrawn person, another event) is {@code 404}.
   */
  public ParticipantSelf target(ParticipantSelf self, UUID targetId) {
    if (targetId.equals(self.participantId())) {
      return self;
    }
    for (ParticipantIdentity person : members(self)) {
      if (person.id().equals(targetId)) {
        return new ParticipantSelf(person.id(), self.eventId(), self.spaceId(), person.name());
      }
    }
    throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
  }

  /**
   * The people of the event linked to this Kakao account with a {@code SUBMITTED} application,
   * oldest first: the family a family check-in QR (DEC-135) stands for when it is scanned.
   */
  public List<ParticipantIdentity> submitted(UUID spaceId, UUID eventId, String kakaoUserId) {
    List<ParticipantIdentity> people = new ArrayList<>();
    for (ParticipantIdentity person :
        participants.findByKakaoUserId(spaceId, eventId, kakaoUserId)) {
      // DEC-158: a waiting person holds no seat, so the family QR does not stand for them.
      if (person.applicationId() != null && !person.waiting()) {
        people.add(person);
      }
    }
    return people;
  }

  /** The participant of the event with this id, withdrawn or not. */
  public Optional<ParticipantIdentity> person(UUID spaceId, UUID eventId, UUID participantId) {
    return participants.findById(spaceId, eventId, participantId);
  }

  private List<ParticipantIdentity> members(ParticipantSelf self, ParticipantIdentity me) {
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
}
