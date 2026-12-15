package app.scene.event.participant;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.event.participant.mapper.ParticipantMapper;
import app.scene.event.participant.param.ParticipantInsert;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** Participant identity rows. Access keys and six-digit numbers are no longer issued (DEC-121). */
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

  /**
   * Everyone of the event with this phone, oldest first (DEC-130: a guardian's phone may hold
   * several people). Never shown before the caller has checked who is asking.
   */
  public List<ParticipantIdentity> findByPhoneKey(UUID spaceId, UUID eventId, String phoneKey) {
    return participants.findByPhoneKey(spaceId, eventId, phoneKey);
  }

  /** The one person of the event with this phone and this name (DEC-130), if any. */
  public Optional<ParticipantIdentity> findByPhoneKeyAndName(
      UUID spaceId, UUID eventId, String phoneKey, String name) {
    return withName(findByPhoneKey(spaceId, eventId, phoneKey), name);
  }

  /** Everyone of the event linked to this Kakao account, oldest first (DEC-130). */
  public List<ParticipantIdentity> findByKakaoUserId(
      UUID spaceId, UUID eventId, String kakaoUserId) {
    return participants.findByKakaoUserId(spaceId, eventId, kakaoUserId);
  }

  /** The one person of the event with this Kakao account and this name (DEC-130), if any. */
  public Optional<ParticipantIdentity> findByKakaoUserIdAndName(
      UUID spaceId, UUID eventId, String kakaoUserId, String name) {
    return withName(findByKakaoUserId(spaceId, eventId, kakaoUserId), name);
  }

  /** Compared in code with {@link ParticipantSecrets#nameKey}, not with the stored column. */
  private static Optional<ParticipantIdentity> withName(
      List<ParticipantIdentity> people, String name) {
    for (ParticipantIdentity person : people) {
      if (ParticipantSecrets.sameName(person.name(), name)) {
        return Optional.of(person);
      }
    }
    return Optional.empty();
  }

  public Optional<ParticipantIdentity> findById(UUID spaceId, UUID eventId, UUID participantId) {
    return Optional.ofNullable(participants.findById(spaceId, eventId, participantId));
  }

  /**
   * Sets how the participant signs in without Kakao and clears the Kakao link (DEC-121 §7·§8). A
   * null hash leaves no way in: "다시 신청 막기".
   */
  @Transactional
  public void updateSignIn(
      UUID spaceId, UUID eventId, UUID participantId, String birthDateHash, Instant now) {
    if (participants.updateSignIn(spaceId, eventId, participantId, birthDateHash, now) != 1) {
      throw new IllegalStateException("participant sign-in was not stored");
    }
  }

  /**
   * Stores a changed name with its key. Another participant of the event with the same phone (or
   * Kakao account) and that name is {@code 409 APPLICATION_ALREADY_EXISTS} (DEC-130).
   */
  @Transactional
  public void updateName(UUID spaceId, UUID eventId, UUID participantId, String name, Instant now) {
    int updated;
    try {
      updated =
          participants.updateName(
              spaceId, eventId, participantId, name, ParticipantSecrets.nameKey(name), now);
    } catch (DuplicateKeyException exception) {
      throw new SceneException(ErrorCode.APPLICATION_ALREADY_EXISTS);
    }
    if (updated != 1) {
      throw new IllegalStateException("participant name was not stored");
    }
  }

  /**
   * An operator changes the participant's phone (DEC-088 §2). Throws {@code DuplicateKeyException}
   * when another participant of the event has the same phone and the same name (DEC-130).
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
