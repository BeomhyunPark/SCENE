package app.scene.event.notification;

import java.util.UUID;

/**
 * Participant read count of one notification target (D6, DEC-082 Follow-up 2026-12-03). {@code
 * total} is the participants who received a notification pointing at the target and still have a
 * {@code SUBMITTED} application; {@code read} is those of them with none of those notifications
 * unread.
 */
public record TargetReads(UUID targetId, int read, int total) {}
