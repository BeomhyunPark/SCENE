package app.scene.event.application;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.event.lifecycle.EventAccessGate;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.lifecycle.EventRow;
import app.scene.event.lifecycle.EventZone;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 식수 현황 (#454, DEC-089): per meal slot, the planned count of the submitted applications and the
 * count that reflects arrivals. Read access is the same as the application summary and the check-in
 * summary: effective {@code EVENT_READ}, or an active space OWNER or ADMIN. Every lifecycle state
 * reads; no audit row.
 *
 * <p>Attended slots are {@link AttendedSlots} (the summary's, the board's and the table's rule), so
 * {@code planned} equals the summary's meal count. Arrival is a current {@code CHECKED_IN}
 * check-in. A participant who has not arrived is {@code coming} for a slot while the start of their
 * run of attended slots has not passed, and {@code missing} after ({@link MealTally}).
 */
@Service
public class MealCountService {

  private final EventAccessGate gate;
  private final EventRepository events;
  private final OperatorApplicationService reads;
  private final ArrivalSource source;
  private final Clock clock;

  public MealCountService(
      EventAccessGate gate,
      EventRepository events,
      OperatorApplicationService reads,
      ArrivalSource source,
      Clock clock) {
    this.gate = gate;
    this.events = events;
    this.reads = reads;
    this.source = source;
    this.clock = clock;
  }

  @Transactional(readOnly = true)
  public MealCounts read(UUID actorId, UUID eventId) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!reads.mayRead(opened, actorId)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    return count(opened.location().spaceId(), eventId);
  }

  /**
   * The same numbers without an access check, for a caller that has already checked one (개인정보 삭제
   * keeps them as anonymous numbers, DEC-113). Must run inside the caller's transaction.
   */
  public MealCounts count(UUID spaceId, UUID eventId) {
    Instant now = clock.instant().truncatedTo(ChronoUnit.SECONDS);
    Optional<EventRow> event = events.find(spaceId, eventId);
    String eventStatus = event.map(EventRow::lifecycleStatus).orElse(null);
    ZoneId zone = event.map(EventRow::zone).orElse(EventZone.DEFAULT);

    ArrivalSource.Loaded loaded = source.load(spaceId, eventId, zone);
    List<ArrivalSource.Person> people = loaded.people();
    long checkedIn = people.stream().filter(ArrivalSource.Person::arrived).count();
    long allergy = people.stream().filter(person -> person.allergy() != null).count();
    if (loaded.days().isEmpty()) {
      return new MealCounts(
          eventStatus,
          now,
          null,
          people.size(),
          checkedIn,
          allergy,
          new MealCounts.Unknown(0, 0),
          List.of());
    }

    List<MealTally.Person> tallied = new ArrayList<>();
    for (ArrivalSource.Person person : people) {
      tallied.add(new MealTally.Person(person.attended(), person.arrived(), person.departedAt()));
    }
    MealTally.Result result =
        MealTally.count(loaded.days(), loaded.scheduled(), tallied, now, loaded.zone());
    return new MealCounts(
        eventStatus,
        now,
        result.nextSlotId(),
        people.size(),
        checkedIn,
        allergy,
        result.unknown(),
        result.days());
  }
}
