package app.scene.event.application.param;

import java.time.Instant;
import java.util.UUID;

/** Applications that belong to one event. */
public final class EventApplicationKey {

  private final UUID spaceId;
  private final UUID eventId;
  private final Instant since;

  private EventApplicationKey(UUID spaceId, UUID eventId, Instant since) {
    this.spaceId = spaceId;
    this.eventId = eventId;
    this.since = since;
  }

  public static EventApplicationKey of(UUID spaceId, UUID eventId) {
    return new EventApplicationKey(spaceId, eventId, null);
  }

  /**
   * With 날마다 도착·귀가 (#1305): {@code since} is the start of today for a daily event, so only today's
   * arrival counts; null for a whole-event one.
   */
  public static EventApplicationKey of(UUID spaceId, UUID eventId, Instant since) {
    return new EventApplicationKey(spaceId, eventId, since);
  }

  public Instant getSince() {
    return since;
  }

  public UUID getSpaceId() {
    return spaceId;
  }

  public UUID getEventId() {
    return eventId;
  }
}
