package app.scene.event.trash;

import app.scene.event.trash.mapper.EventTrashMapper;
import app.scene.space.SpaceEvents;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * Deletes every event of a space being deleted (DEC-123), with the same table list as the trash
 * purge ({@link EventPurge#TABLES}). Runs inside the caller's transaction.
 */
@Component
class SpaceEventPurge implements SpaceEvents {

  private final EventTrashMapper trash;

  SpaceEventPurge(EventTrashMapper trash) {
    this.trash = trash;
  }

  @Override
  public List<ActiveEvent> findActive(UUID spaceId) {
    return trash.findActiveInSpace(spaceId);
  }

  @Override
  public List<ActiveEvent> lockAndFindActive(UUID spaceId) {
    trash.lockSpaceEvents(spaceId);
    return trash.findActiveInSpace(spaceId);
  }

  @Override
  public int deleteAll(UUID spaceId) {
    for (String table : EventPurge.TABLES) {
      trash.deleteSpaceRows(table, spaceId);
    }
    return trash.deleteSpaceEvents(spaceId);
  }
}
