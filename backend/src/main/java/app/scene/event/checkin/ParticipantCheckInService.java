package app.scene.event.checkin;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.lifecycle.EventRow;
import app.scene.event.participant.ParticipantSelf;
import java.time.Clock;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The signed-in participant's QR value (#283, DEC-071). The event state decides first: {@code
 * ENDED} and {@code ARCHIVED} are {@code ENDED}. In a {@code DRAFT} or {@code ACTIVE} event
 * (DEC-111 §2: the QR shows from the application on, scanning waits for the event to start) a
 * participant without a SUBMITTED application is {@code NOT_ELIGIBLE}. Only {@code AVAILABLE}
 * carries the value, recomputed by {@link CheckInCodes} and never stored. With no configured secret
 * an {@code AVAILABLE} answer would carry no usable value, so it is {@code 404 RESOURCE_NOT_FOUND},
 * the same answer operator QR check-in gives. Nothing here writes audit or logs the value.
 */
@Service
public class ParticipantCheckInService {

  private final EventRepository events;
  private final CheckInRepository checkIns;
  private final CheckInCodes codes;
  private final DepartureRepository departures;
  private final Clock clock;

  public ParticipantCheckInService(
      EventRepository events,
      CheckInRepository checkIns,
      CheckInCodes codes,
      DepartureRepository departures,
      Clock clock) {
    this.events = events;
    this.checkIns = checkIns;
    this.codes = codes;
    this.departures = departures;
    this.clock = clock;
  }

  @Transactional(readOnly = true)
  public ParticipantCheckIn current(ParticipantSelf self) {
    UUID spaceId = self.spaceId();
    UUID eventId = self.eventId();
    UUID participantId = self.participantId();
    EventRow event = events.find(spaceId, eventId).orElseThrow(ParticipantCheckInService::missing);
    CheckInTarget target =
        checkIns
            .findTarget(spaceId, eventId, participantId)
            .orElseThrow(ParticipantCheckInService::missing);
    // 날마다 (#1305): a daily event shows today's arrival and departure only.
    Instant since = CheckInDay.since(event, clock.instant());
    Optional<CheckIn> row = checkIns.findByParticipant(spaceId, eventId, participantId);
    boolean checkedIn = row.map(checkIn -> checkIn.checkedInSince(since)).orElse(false);
    Instant checkedInAt = checkedIn ? row.get().checkedInAt() : null;
    Instant departedAt = departedAt(departures, spaceId, eventId, participantId, since);

    String status = status(event.lifecycleStatus(), target.submitted());
    if (!ParticipantCheckIn.AVAILABLE.equals(status)) {
      return new ParticipantCheckIn(status, null, checkedIn, checkedInAt, departedAt);
    }
    String code =
        codes.issue(eventId, participantId).orElseThrow(ParticipantCheckInService::missing);
    return new ParticipantCheckIn(status, code, checkedIn, checkedInAt, departedAt);
  }

  /**
   * The 귀가 time while the participant's departure row is {@code DEPARTED}, otherwise null; today's
   * only for a daily event ({@code since}, #1305).
   */
  static Instant departedAt(
      DepartureRepository departures,
      UUID spaceId,
      UUID eventId,
      UUID participantId,
      Instant since) {
    return departures
        .findByParticipant(spaceId, eventId, participantId)
        .filter(departure -> departure.departedSince(since))
        .map(Departure::departedAt)
        .orElse(null);
  }

  private static String status(String lifecycle, boolean submitted) {
    return switch (lifecycle) {
      case "ENDED", "ARCHIVED" -> ParticipantCheckIn.ENDED;
      case "DRAFT", "ACTIVE" ->
          submitted ? ParticipantCheckIn.AVAILABLE : ParticipantCheckIn.NOT_ELIGIBLE;
      default -> throw new IllegalStateException("unknown event status " + lifecycle);
    };
  }

  private static SceneException missing() {
    return new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
  }
}
