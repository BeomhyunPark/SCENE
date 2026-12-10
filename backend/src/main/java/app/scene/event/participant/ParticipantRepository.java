package app.scene.event.participant;

import app.scene.event.participant.mapper.ParticipantMapper;
import app.scene.event.participant.param.ParticipantInsert;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** Participant identity rows. Access keys and six-digit numbers are no longer issued (DEC-120). */
@Component
public class ParticipantRepository {

  private final ParticipantMapper participants;

  public ParticipantRepository(ParticipantMapper participants) {
    this.participants = participants;
  }

  @Transactional
  public void save(ParticipantInsert insert) {
    if (participants.save(insert) != 1) {
      throw new IllegalStateException("participant was not stored");
    }
  }

  public Optional<ParticipantIdentity> findByPhoneKey(UUID spaceId, UUID eventId, String phoneKey) {
    return Optional.ofNullable(participants.findByPhoneKey(spaceId, eventId, phoneKey));
  }

  public Optional<ParticipantIdentity> findByKakaoUserId(
      UUID spaceId, UUID eventId, String kakaoUserId) {
    return Optional.ofNullable(participants.findByKakaoUserId(spaceId, eventId, kakaoUserId));
  }

  public Optional<ParticipantIdentity> findById(UUID spaceId, UUID eventId, UUID participantId) {
    return Optional.ofNullable(participants.findById(spaceId, eventId, participantId));
  }

  /**
   * Sets how the participant signs in without Kakao and clears the Kakao link (DEC-120 §7·§8). A
   * null hash leaves no way in: "다시 신청 막기".
   */
  @Transactional
  public void updateSignIn(
      UUID spaceId, UUID eventId, UUID participantId, String birthDateHash, Instant now) {
    if (participants.updateSignIn(spaceId, eventId, participantId, birthDateHash, now) != 1) {
      throw new IllegalStateException("participant sign-in was not stored");
    }
  }

  @Transactional
  public void updateName(UUID spaceId, UUID eventId, UUID participantId, String name, Instant now) {
    if (participants.updateName(spaceId, eventId, participantId, name, now) != 1) {
      throw new IllegalStateException("participant name was not stored");
    }
  }

  /**
   * An operator changes the participant's phone (DEC-088 §2). Throws {@code DuplicateKeyException}
   * when another participant of the event has the same phone.
   */
  @Transactional
  public void updatePhone(
      UUID spaceId, UUID eventId, UUID participantId, String phone, Instant now) {
    String digits = ParticipantSecrets.digits(phone);
    if (participants.updatePhone(
            spaceId,
            eventId,
            participantId,
            phone,
            Digests.sha256Hex(phone),
            digits.substring(digits.length() - 4),
            ParticipantSecrets.phoneKey(phone),
            now)
        != 1) {
      throw new IllegalStateException("participant phone was not stored");
    }
  }
}
