package app.scene.event.entry.param;

import java.time.Instant;
import java.util.UUID;

/** A new code for one event. */
public final class EntryWrite {

  private final UUID eventId;
  private final UUID spaceId;
  private final String code;
  private final Instant createdAt;

  private EntryWrite(UUID eventId, UUID spaceId, String code, Instant createdAt) {
    this.eventId = eventId;
    this.spaceId = spaceId;
    this.code = code;
    this.createdAt = createdAt;
  }

  public static EntryWrite of(UUID eventId, UUID spaceId, String code, Instant createdAt) {
    return new EntryWrite(eventId, spaceId, code, createdAt);
  }

  public UUID getEventId() {
    return eventId;
  }

  public UUID getSpaceId() {
    return spaceId;
  }

  public String getCode() {
    return code;
  }

  public Instant getCreatedAt() {
    return createdAt;
  }
}
