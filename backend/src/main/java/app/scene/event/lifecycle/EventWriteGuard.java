package app.scene.event.lifecycle;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import java.util.Map;

/**
 * One place for "can this event still be written" (#802). Call it with the status of the event row
 * the caller has locked.
 *
 * <ul>
 *   <li>{@link #requireDataOpen}: event data (questions, setup, event info, answers, memos, roster
 *       sheet, participant settings, PIN reset). Closed once the event is ENDED ({@code
 *       EVENT_ENDED}) or ARCHIVED ({@code EVENT_ARCHIVED}). Notices and the retrospective are not
 *       event data and do not use this.
 * </ul>
 */
public final class EventWriteGuard {

  private EventWriteGuard() {}

  public static void requireDataOpen(String lifecycleStatus) {
    switch (lifecycleStatus) {
      case "DRAFT", "ACTIVE" -> {}
      case "ENDED" -> throw new SceneException(ErrorCode.EVENT_ENDED);
      case "ARCHIVED" -> throw new SceneException(ErrorCode.EVENT_ARCHIVED);
      default ->
          throw new SceneException(
              ErrorCode.INVALID_STATE_TRANSITION, Map.of("eventStatus", lifecycleStatus));
    }
  }
}
