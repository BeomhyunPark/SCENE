package app.scene.event.lifecycle.param;

import app.scene.event.lifecycle.EventWords;
import java.util.UUID;

/** The word columns of one event (#1302): NULL for 또래·집회·조. */
public final class EventWordsUpdate {

  private final UUID spaceId;
  private final UUID eventId;
  private final EventWords words;

  private EventWordsUpdate(UUID spaceId, UUID eventId, EventWords words) {
    this.spaceId = spaceId;
    this.eventId = eventId;
    this.words = words;
  }

  public static EventWordsUpdate of(UUID spaceId, UUID eventId, EventWords words) {
    return new EventWordsUpdate(spaceId, eventId, words);
  }

  public UUID getSpaceId() {
    return spaceId;
  }

  public UUID getEventId() {
    return eventId;
  }

  public String getCohortWord() {
    return words.cohortColumn();
  }

  public String getMeetingWord() {
    return words.meetingColumn();
  }

  public String getGroupWord() {
    return words.groupColumn();
  }
}
