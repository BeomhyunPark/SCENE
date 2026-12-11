package app.scene.space;

import java.util.List;
import java.util.UUID;

/**
 * Event rows of one space, for deleting the space (DEC-123). {@code space} may not depend on {@code
 * event}, so the event module implements this port.
 */
public interface SpaceEvents {

  /** Events of the space that are running ({@code ACTIVE}), in name order. No lock. */
  List<ActiveEvent> findActive(UUID spaceId);

  /**
   * Same as {@link #findActive}, after locking every event row of the space, so no event of it
   * starts or is purged until the transaction ends.
   */
  List<ActiveEvent> lockAndFindActive(UUID spaceId);

  /**
   * Deletes every event of the space, trashed ones included, with every row that belongs to them.
   * Returns how many events were deleted.
   */
  int deleteAll(UUID spaceId);

  record ActiveEvent(UUID eventId, String name) {}
}
