package app.scene.event.transfer.param;

import java.util.UUID;

/** Query or update values bound into one MyBatis statement. */
public final class TransferEventQuery {

  private final UUID spaceId;
  private final UUID eventId;
  private final String handoverStatus;
  private final boolean runningOnly;

  private TransferEventQuery(
      UUID spaceId, UUID eventId, String handoverStatus, boolean runningOnly) {
    this.spaceId = spaceId;
    this.eventId = eventId;
    this.handoverStatus = handoverStatus;
    this.runningOnly = runningOnly;
  }

  public static TransferEventQuery of(
      UUID spaceId, UUID eventId, String handoverStatus, boolean runningOnly) {
    return new TransferEventQuery(spaceId, eventId, handoverStatus, runningOnly);
  }

  public UUID getSpaceId() {
    return spaceId;
  }

  public UUID getEventId() {
    return eventId;
  }

  public String getHandoverStatus() {
    return handoverStatus;
  }

  public boolean isRunningOnly() {
    return runningOnly;
  }
}
