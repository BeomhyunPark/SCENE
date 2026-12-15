package app.scene.event.participant.param;

import java.time.Instant;
import java.util.UUID;

/**
 * One participant identity row with the phone key (DEC-078 §1) and how the person signs in
 * (DEC-121): the Kakao member number, or the birth-date hash, or neither for someone an operator
 * added without a birth date. The stored name key (DEC-130) is folded from the name.
 */
public final class ParticipantInsert {

  private final UUID id;
  private final UUID spaceId;
  private final UUID eventId;
  private final String name;
  private final String phone;
  private final String phoneHash;
  private final String phoneLast4;
  private final String phoneKey;
  private final String kakaoUserId;
  private final String birthDateHash;
  private final Instant createdAt;
  private final Instant updatedAt;

  private ParticipantInsert(
      UUID id,
      UUID spaceId,
      UUID eventId,
      String name,
      String phone,
      String phoneHash,
      String phoneLast4,
      String phoneKey,
      String kakaoUserId,
      String birthDateHash,
      Instant createdAt,
      Instant updatedAt) {
    this.id = id;
    this.spaceId = spaceId;
    this.eventId = eventId;
    this.name = name;
    this.phone = phone;
    this.phoneHash = phoneHash;
    this.phoneLast4 = phoneLast4;
    this.phoneKey = phoneKey;
    this.kakaoUserId = kakaoUserId;
    this.birthDateHash = birthDateHash;
    this.createdAt = createdAt;
    this.updatedAt = updatedAt;
  }

  public static ParticipantInsert of(
      UUID id,
      UUID spaceId,
      UUID eventId,
      String name,
      String phone,
      String phoneHash,
      String phoneLast4,
      String phoneKey,
      String kakaoUserId,
      String birthDateHash,
      Instant createdAt,
      Instant updatedAt) {
    return new ParticipantInsert(
        id,
        spaceId,
        eventId,
        name,
        phone,
        phoneHash,
        phoneLast4,
        phoneKey,
        kakaoUserId,
        birthDateHash,
        createdAt,
        updatedAt);
  }

  public UUID getId() {
    return id;
  }

  public UUID getSpaceId() {
    return spaceId;
  }

  public UUID getEventId() {
    return eventId;
  }

  public String getName() {
    return name;
  }

  /** The folded name (DEC-130), always from {@link #getName()}. */
  public String getNameKey() {
    return app.scene.event.participant.ParticipantSecrets.nameKey(name);
  }

  public String getPhone() {
    return phone;
  }

  public String getPhoneHash() {
    return phoneHash;
  }

  public String getPhoneLast4() {
    return phoneLast4;
  }

  public String getPhoneKey() {
    return phoneKey;
  }

  public String getKakaoUserId() {
    return kakaoUserId;
  }

  public String getBirthDateHash() {
    return birthDateHash;
  }

  public Instant getCreatedAt() {
    return createdAt;
  }

  public Instant getUpdatedAt() {
    return updatedAt;
  }
}
