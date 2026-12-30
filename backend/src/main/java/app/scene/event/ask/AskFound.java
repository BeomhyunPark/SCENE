package app.scene.event.ask;

import app.scene.event.ask.AskViews.Answer;
import java.util.Collection;
import java.util.Set;
import java.util.UUID;

/** An answer and the participants it shows. */
record AskFound(Answer answer, Set<UUID> participants) {

  static AskFound of(Answer answer) {
    return new AskFound(answer, Set.of());
  }

  static AskFound of(Answer answer, Collection<UUID> participants) {
    return new AskFound(answer, Set.copyOf(participants));
  }
}
