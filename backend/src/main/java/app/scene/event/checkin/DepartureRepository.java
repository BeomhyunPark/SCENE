package app.scene.event.checkin;

import app.scene.event.checkin.mapper.DepartureMapper;
import app.scene.event.checkin.param.CheckInParam;
import java.time.Instant;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Component;

/** {@code departures} current rows and {@code departure_logs} history (#964, DEC-117). */
@Component
public class DepartureRepository {

  private final DepartureMapper departures;

  public DepartureRepository(DepartureMapper departures) {
    this.departures = departures;
  }

  public Optional<Departure> find(UUID spaceId, UUID eventId, UUID departureId) {
    return Optional.ofNullable(
        departures.findDeparture(CheckInParam.of(spaceId, eventId).checkIn(departureId)));
  }

  public Optional<Departure> findByParticipant(UUID spaceId, UUID eventId, UUID participantId) {
    return Optional.ofNullable(
        departures.findDeparture(CheckInParam.of(spaceId, eventId).participant(participantId)));
  }

  /** Current rows by participant, {@code DEPARTED} and {@code CANCELLED} alike. */
  public Map<UUID, Departure> byParticipant(UUID spaceId, UUID eventId) {
    Map<UUID, Departure> out = new HashMap<>();
    for (Departure row : departures.findDepartures(CheckInParam.of(spaceId, eventId))) {
      out.put(row.participantId(), row);
    }
    return out;
  }

  public Optional<KeyedLog> findKeyedLog(UUID spaceId, UUID eventId, String idempotencyKey) {
    return Optional.ofNullable(
        departures.findKeyedLog(CheckInParam.of(spaceId, eventId).idempotencyKey(idempotencyKey)));
  }

  public void insertDeparted(
      UUID spaceId,
      UUID eventId,
      UUID departureId,
      UUID participantId,
      String method,
      String pickedUpBy,
      UUID actorId,
      Instant at) {
    departures.insertDeparture(
        CheckInParam.of(spaceId, eventId)
            .checkIn(departureId)
            .participant(participantId)
            .method(method)
            .pickedUpBy(pickedUpBy)
            .actor(actorId, at));
  }

  /**
   * Returns false when the row is not CANCELLED. {@code pickedUpBy} replaces the cancelled value.
   */
  public boolean markDeparted(
      UUID spaceId,
      UUID eventId,
      UUID departureId,
      String method,
      String pickedUpBy,
      UUID actorId,
      Instant at) {
    return departures.updateDeparted(
            CheckInParam.of(spaceId, eventId)
                .checkIn(departureId)
                .method(method)
                .pickedUpBy(pickedUpBy)
                .actor(actorId, at))
        == 1;
  }

  /** Returns false when the row is not DEPARTED. */
  public boolean markCancelled(
      UUID spaceId, UUID eventId, UUID departureId, String reason, UUID actorId, Instant at) {
    return departures.updateCancelled(
            CheckInParam.of(spaceId, eventId)
                .checkIn(departureId)
                .reason(reason)
                .actor(actorId, at))
        == 1;
  }

  public void saveLog(
      UUID spaceId,
      UUID eventId,
      UUID departureId,
      UUID participantId,
      String action,
      String method,
      String pickedUpBy,
      String reason,
      String idempotencyKey,
      UUID actorId,
      Instant at) {
    departures.insertLog(
        CheckInParam.of(spaceId, eventId)
            .log(UUID.randomUUID(), action)
            .checkIn(departureId)
            .participant(participantId)
            .method(method)
            .pickedUpBy(pickedUpBy)
            .reason(reason)
            .idempotencyKey(idempotencyKey)
            .actor(actorId, at));
  }
}
