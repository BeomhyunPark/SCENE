package app.scene.event.notice;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** A notice for operators (notice-contract §1), every status and audience. */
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
    Reads reads) {

  /** One audience entry as stored ({@code {"type": "ALL"}}). */
  public record AudienceEntry(String type) {}

  /**
   * "읽음 M/N" (D6, DEC-082 Follow-up 2026-12-03). Only on a {@code PUBLISHED} notice whose audience
   * includes participants; {@code null} otherwise. Counted from the notifications the notice made.
   */
  public record Reads(int read, int total) {
    static final Reads NONE = new Reads(0, 0);
  }
}
