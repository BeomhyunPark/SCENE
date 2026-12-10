package app.scene.event.trash;

import java.time.Clock;
import java.time.Instant;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Deletes trashed events whose 30 days are over (#888), one transaction per event. The next run
 * starts an hour after the previous one finishes. A failure is not caught, so the event stays in
 * the trash for the next run.
 */
@Component
public class EventPurgeJob {

  static final long DELAY_MILLIS = 3_600_000;

  private final EventTrashService trash;
  private final Clock clock;

  public EventPurgeJob(EventTrashService trash, Clock clock) {
    this.trash = trash;
    this.clock = clock;
  }

  @Scheduled(fixedDelay = DELAY_MILLIS)
  public void purgeDue() {
    Instant now = clock.instant();
    for (TrashedEventRow row : trash.due(now)) {
      trash.purge(row.id(), now);
    }
  }
}
