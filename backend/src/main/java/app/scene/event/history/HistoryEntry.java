package app.scene.event.history;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** One line of the history list (DEC-094 §3). Names and titles only; no phone, answer or reason. */
public record HistoryEntry(
    UUID entryId,
    String kind,
    HistoryCategory category,
    Instant occurredAt,
    Actor actor,
    Person participant,
    String from,
    String to,
    Notice notice,
    List<String> changedFields) {

  /** {@code OPERATOR} with the display name, or {@code PARTICIPANT} (the participant themself). */
  public record Actor(String type, String name) {}

  /** {@code applicationId} is the participant's current application. */
  public record Person(UUID participantId, UUID applicationId, String name) {}

  public record Notice(UUID noticeId, String title) {}
}
