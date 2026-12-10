package app.scene.event.participant;

import java.util.UUID;

/** Signed-in participant. Phone, Kakao member number and birth-date hash stay off this body. */
public record ParticipantSelf(UUID participantId, UUID eventId, UUID spaceId, String name) {}
