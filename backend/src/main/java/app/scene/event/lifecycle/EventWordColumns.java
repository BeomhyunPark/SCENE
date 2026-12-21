package app.scene.event.lifecycle;

/** The stored word columns of one event (#1302), NULL for 또래·집회·조. */
public record EventWordColumns(String cohortWord, String meetingWord, String groupWord) {

  public EventWords words() {
    return EventWords.of(cohortWord, meetingWord, groupWord);
  }
}
