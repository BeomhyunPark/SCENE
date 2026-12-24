package app.scene.event.privacycleanup;

import java.time.Clock;
import java.time.Instant;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * 보관 기간 (#1395, DEC-153): tells the OWNERs a week before, then deletes the participants of events
 * whose retention day has come, one transaction per event. The next run starts an hour after the
 * previous one finishes. A failure is not caught, so the event is taken again by the next run.
 */
@Component
public class PrivacyRetentionJob {

  static final long DELAY_MILLIS = 3_600_000;

  private final PrivacyCleanupService cleanups;
  private final Clock clock;

  public PrivacyRetentionJob(PrivacyCleanupService cleanups, Clock clock) {
    this.cleanups = cleanups;
    this.clock = clock;
  }

  @Scheduled(fixedDelay = DELAY_MILLIS)
  public void runDue() {
    Instant now = clock.instant();
    for (PrivacyDueEvent due : cleanups.dueSoon(now)) {
      cleanups.warn(due, now);
    }
    for (PrivacyDueEvent due : cleanups.dueNow(now)) {
      cleanups.deleteDue(due, now);
    }
  }
}
