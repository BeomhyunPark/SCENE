package app.scene.event.checkin;

import app.scene.event.lifecycle.EventRepository;
import java.time.Clock;
import java.time.Instant;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * {@link CheckInDay#since} for the screens outside the desk that show who is here (#1305): the
 * applicant table, the meal counts, a 조's members and the participant's own check-in. Null for a
 * whole-event event, so those reads stay what they were.
 */
@Component
public class CheckInToday {

  private final EventRepository events;
  private final Clock clock;

  public CheckInToday(EventRepository events, Clock clock) {
    this.events = events;
    this.clock = clock;
  }

  /** The start of today for a daily event, null otherwise or when the event is gone. */
  public Instant since(UUID spaceId, UUID eventId) {
    return events
        .find(spaceId, eventId)
        .map(event -> CheckInDay.since(event, clock.instant()))
        .orElse(null);
  }
}
