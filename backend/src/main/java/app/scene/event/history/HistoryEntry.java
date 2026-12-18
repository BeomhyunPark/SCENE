package app.scene.event.history;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * One line of the history list (DEC-094 §3). Names and titles only; no phone or reason. {@code
 * changes} (#1279) is filled for {@code APPLICATION_REVISED} when the reader holds {@code
 * PARTICIPANT_READ}: each changed question with its answer before and after as text ({@code from},
 * {@code to}; "" is no answer, both null for a phone question). Otherwise it is empty.
 */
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
    List<String> changedFields,
    List<Change> changes) {

  /** {@code OPERATOR} with the display name, or {@code PARTICIPANT} (the participant themself). */
  public record Actor(String type, String name) {}

  /** {@code applicationId} is the participant's current application. */
  public record Person(UUID participantId, UUID applicationId, String name) {}

  public record Notice(UUID noticeId, String title) {}

  public record Change(String label, String from, String to) {}
}
