package app.scene.space;

import app.scene.common.retention.RetentionSource;
import app.scene.space.mapper.SpaceDeletionMapper;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * Deletes a space whose only active member leaves (DEC-123). Events go first through {@link
 * SpaceEvents}, then the space's own tables, children before parents, then the space row. Every
 * table with a {@code space_id} column is in {@link #TABLES}, {@link #KEPT} or the event purge
 * list; {@code OperatorLeaveHttpIT} checks that against the live schema.
 */
@Component
public class SpaceDeletion {

  public static final List<String> TABLES =
      List.of(
          "app_errors",
          "space_notifications",
          "space_invitations",
          "ai_usage",
          "ai_credit_months",
          "ai_credit_limits",
          "members");

  /**
   * Kept with no foreign key to the space: the audit trail, where the {@code SPACE_DELETED} row
   * says who deleted the space and when, the 개인정보 처리 기록 (two years), and the terms agreements, the
   * record of who agreed to which terms. None holds names or phone numbers. The loop here leaves
   * them; the terms rows are moved to {@code retained_records} for five years by their {@code
   * RetentionSource} (#1394).
   */
  public static final Set<String> KEPT =
      Set.of("audit_logs", "personal_data_logs", "terms_agreements");

  private final SpaceDeletionMapper spaces;
  private final SpaceEvents events;
  private final List<RetentionSource> retention;

  public SpaceDeletion(
      SpaceDeletionMapper spaces, SpaceEvents events, List<RetentionSource> retention) {
    this.spaces = spaces;
    this.events = events;
    this.retention = retention;
  }

  /** True when no one but {@code userId} is an active member. No lock. */
  public boolean soleMember(UUID spaceId, UUID userId) {
    return spaces.countOtherActive(spaceId, userId) == 0;
  }

  /**
   * Locks the space row, the lock invitation accept also takes, so the member count read after it
   * holds until the transaction ends. Returns false when the space is gone.
   */
  public boolean lock(UUID spaceId) {
    return spaces.lockSpace(spaceId) != null;
  }

  public List<SpaceEvents.ActiveEvent> activeEvents(UUID spaceId) {
    return events.findActive(spaceId);
  }

  /** Locks every event row, then returns the running ones. Call after {@link #lock}. */
  public List<SpaceEvents.ActiveEvent> lockEventsAndFindActive(UUID spaceId) {
    return events.lockAndFindActive(spaceId);
  }

  /**
   * Deletes the space and everything in it. Call inside the transaction that holds {@link #lock}.
   * Returns how many events were deleted.
   */
  public int delete(UUID spaceId) {
    int deletedEvents = events.deleteAll(spaceId);
    // Records a law says to keep go apart first (#1394).
    for (RetentionSource source : retention) {
      source.spaceDeleted(spaceId);
    }
    for (String table : TABLES) {
      spaces.deleteRows(table, spaceId);
    }
    if (spaces.deleteSpace(spaceId) != 1) {
      throw new IllegalStateException("space was not deleted");
    }
    return deletedEvents;
  }
}
