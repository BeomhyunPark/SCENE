package app.scene.event.history;

import java.time.Instant;
import java.util.UUID;

/** SQL values for {@code HistoryQueryMapper.findPage}. {@code category} null reads every source. */
public final class HistoryParam {

  private final UUID spaceId;
  private final UUID eventId;
  private final String category;
  private final Instant cursorAt;
  private final UUID cursorId;
  private final int limit;
  private final boolean fees;

  HistoryParam(UUID spaceId, UUID eventId, HistoryQuery query, boolean fees) {
    this.spaceId = spaceId;
    this.eventId = eventId;
    this.category = query.category() == null ? null : query.category().name();
    this.cursorAt = query.cursor() == null ? null : query.cursor().at();
    this.cursorId = query.cursor() == null ? null : query.cursor().id();
    this.limit = query.limit() + 1;
    this.fees = fees;
  }

  public UUID getSpaceId() {
    return spaceId;
  }

  public UUID getEventId() {
    return eventId;
  }

  public String getCategory() {
    return category;
  }

  public Instant getCursorAt() {
    return cursorAt;
  }

  public UUID getCursorId() {
    return cursorId;
  }

  public int getLimit() {
    return limit;
  }

  /** Whether the reader holds {@code FINANCE_READ}: only then 입금 확인 lines are read (DEC-132). */
  public boolean isFees() {
    return fees;
  }
}
