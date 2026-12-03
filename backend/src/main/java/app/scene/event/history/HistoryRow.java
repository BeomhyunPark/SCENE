package app.scene.event.history;

import java.time.Instant;
import java.util.UUID;

/** One merged row from {@code HistoryQueryMapper}. Not sent as is. */
public record HistoryRow(
    UUID entryId,
    String kind,
    Instant occurredAt,
    String actorType,
    String actorName,
    UUID participantId,
    UUID applicationId,
    String participantName,
    String fromName,
    String toName,
    UUID noticeId,
    String noticeTitle,
    String changes) {}
