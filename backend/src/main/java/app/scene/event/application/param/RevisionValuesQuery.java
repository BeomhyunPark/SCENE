package app.scene.event.application.param;

import java.util.List;
import java.util.UUID;

/** The revisions (application ids) of one event whose changed answers are read. */
public final class RevisionValuesQuery {

  private final UUID spaceId;
  private final UUID eventId;
  private final List<UUID> applicationIds;

  private RevisionValuesQuery(UUID spaceId, UUID eventId, List<UUID> applicationIds) {
    this.spaceId = spaceId;
    this.eventId = eventId;
    this.applicationIds = applicationIds;
  }

  public static RevisionValuesQuery of(UUID spaceId, UUID eventId, List<UUID> applicationIds) {
    return new RevisionValuesQuery(spaceId, eventId, List.copyOf(applicationIds));
  }

  public UUID getSpaceId() {
    return spaceId;
  }

  public UUID getEventId() {
    return eventId;
  }

  public List<UUID> getApplicationIds() {
    return applicationIds;
  }
}
