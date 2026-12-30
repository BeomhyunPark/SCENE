package app.scene.event.notification;

import java.util.UUID;

/**
 * Whether one participant with a {@code SUBMITTED} application has an unread notification pointing
 * at a target, the same rule as {@link TargetReads}.
 */
public record ParticipantRead(UUID targetId, UUID participantId, boolean unread) {}
