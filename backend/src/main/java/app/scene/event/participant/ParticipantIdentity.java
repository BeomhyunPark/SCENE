package app.scene.event.participant;

import java.util.UUID;

/**
 * One participant for sign-in and re-submit (DEC-078, DEC-121). {@code kakaoUserId} is the Kakao
 * member number of a participant who applied with Kakao; {@code birthDateHash} is the bcrypt hash
 * of the exception path. Neither leaves the server. {@code applicationId} is the current {@code
 * SUBMITTED} application, or the {@code WAITING} one with {@code waiting} true (DEC-158), or null.
 */
public record ParticipantIdentity(
    UUID id,
    UUID spaceId,
    UUID eventId,
    String name,
    String phone,
    String kakaoUserId,
    String birthDateHash,
    UUID applicationId,
    boolean waiting) {}
