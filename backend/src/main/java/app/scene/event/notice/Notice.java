package app.scene.event.notice;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * A notice for operators (notice-contract §1), every status and audience. {@code teamIds} are the
 * teams that read it (#1273), empty for the 준비팀 alone and for a team reader. {@code photoIds} are
 * its photos in order (DEC-185).
 */
public record Notice(
    UUID noticeId,
    String title,
    String body,
    boolean important,
    boolean pinned,
    List<AudienceEntry> audience,
    String status,
    int version,
    Instant firstPublishedAt,
    Instant publishedAt,
    Instant editedAt,
    Instant archivedAt,
    String createdByDisplayName,
    String updatedByDisplayName,
    Instant updatedAt,
    Reads reads,
    List<UUID> teamIds,
    List<UUID> photoIds) {

  /**
   * One audience entry as stored ({@code {"type": "ALL"}}). A type with ids (DEC-178) has {@code
   * targets} in board order; the others have no such key.
   */
  public record AudienceEntry(
      String type, @JsonInclude(JsonInclude.Include.NON_NULL) List<Target> targets) {}

  /**
   * A picked group, ride ({@code leg} {@code OUTBOUND} or {@code RETURN}) or room. {@code name} is
   * null when the latest publication no longer has it.
   */
  public record Target(
      UUID id, String name, @JsonInclude(JsonInclude.Include.NON_NULL) String leg) {}

  /**
   * "읽음 M/N" (D6, DEC-082 Follow-up 2026-12-03). Only on a {@code PUBLISHED} notice whose audience
   * includes participants; {@code null} otherwise. Counted from the notifications the notice made.
   */
  public record Reads(int read, int total) {
    static final Reads NONE = new Reads(0, 0);
  }
}
