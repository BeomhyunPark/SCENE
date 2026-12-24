package app.scene.event.capacity;

import java.time.Instant;
import java.util.UUID;

/**
 * One person whose current application is {@code WAITING}. {@code familyKey} is the Kakao account,
 * or the phone when there is none: the people a guardian applied for share it and are drawn and
 * seated together. {@code waitRank} is null before a lottery is drawn.
 */
public record WaitingRow(
    UUID participantId,
    UUID applicationId,
    String name,
    String familyKey,
    Long waitRank,
    Instant appliedAt) {}
