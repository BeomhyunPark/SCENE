package app.scene.event.checkin;

import app.scene.common.audit.AuditActions;
import app.scene.common.audit.AuditLogRepository;
import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.permission.Permission;
import app.scene.event.lifecycle.EventAccessGate;
import app.scene.event.lifecycle.EventRepository;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Departure check (#964, DEC-117, api.md "귀가"): the second check point after the arrival (roadmap
 * §3 structure 7). It takes the arrival's QR, request body, {@code Idempotency-Key}, permission
 * ({@code CHECKIN_WRITE}), event state and date rule and order from {@link CheckInService}: 404 →
 * 403 → 400 → 409 state → 404 target → same key → 409 eligibility → result. Only a person with a
 * SUBMITTED application whose arrival is checked in now can leave ({@code reason: NOT_CHECKED_IN}
 * otherwise). A repeat is {@code ALREADY_DEPARTED}, a repeat cancel {@code ALREADY_CANCELLED}. Each
 * write adds a history row and an audit row in the same transaction. A record may carry {@code
 * pickedUpBy} (데려간 사람, #1229, DEC-133): free text up to {@link #PICKED_UP_BY_MAX} characters, for
 * any event type (DEC-003). It is stored on the row and its history, never in the audit detail.
 */
@Service
public class DepartureService {

  static final String NOT_CHECKED_IN = "NOT_CHECKED_IN";
  public static final int PICKED_UP_BY_MAX = 50;

  private final EventAccessGate gate;
  private final EventRepository events;
  private final CheckInService checkIns;
  private final CheckInRepository arrivals;
  private final DepartureRepository departures;
  private final AuditLogRepository auditLogs;
  private final JsonMapper json;

  public DepartureService(
      EventAccessGate gate,
      EventRepository events,
      CheckInService checkIns,
      CheckInRepository arrivals,
      DepartureRepository departures,
      AuditLogRepository auditLogs,
      JsonMapper json) {
    this.gate = gate;
    this.events = events;
    this.checkIns = checkIns;
    this.arrivals = arrivals;
    this.departures = departures;
    this.auditLogs = auditLogs;
    this.json = json;
  }

  @Transactional
  public DepartureResult depart(UUID actorId, UUID eventId, String idempotencyKey, JsonNode body) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!checkIns.allows(opened, actorId, Permission.CHECKIN_WRITE)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    String key = CheckInService.requiredKey(idempotencyKey);
    CheckInService.Request request = CheckInService.checkInRequest(body);
    String pickedUpBy = optionalPickedUpBy(body);
    UUID spaceId = opened.location().spaceId();
    Instant since = checkIns.requireWritable(events.getForUpdate(spaceId, eventId));

    CheckInTarget target = checkIns.target(spaceId, eventId, request);
    DepartureResult result =
        leave(spaceId, eventId, actorId, target, request.method(), pickedUpBy, key, since);
    if (CheckInService.NOT_SUBMITTED.equals(result.result())
        || NOT_CHECKED_IN.equals(result.result())) {
      throw new SceneException(
          ErrorCode.INVALID_STATE_TRANSITION, Map.of("reason", result.result()));
    }
    return result;
  }

  /**
   * Several people at once (DEC-135, #1242), like {@link CheckInService#checkInBatch}: one family
   * QR or the desk's selection, one {@code pickedUpBy} for all, each person under its own derived
   * key. A person who cannot leave is a result ({@code APPLICATION_NOT_SUBMITTED} or {@code
   * NOT_CHECKED_IN}, no {@code departure}), not an error.
   */
  @Transactional
  public BatchResult<DepartureResult> departBatch(
      UUID actorId, UUID eventId, String idempotencyKey, JsonNode body) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!checkIns.allows(opened, actorId, Permission.CHECKIN_WRITE)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    String key = CheckInService.requiredKey(idempotencyKey);
    CheckInService.BatchRequest request = CheckInService.batchRequest(body);
    String pickedUpBy = optionalPickedUpBy(body);
    UUID spaceId = opened.location().spaceId();
    Instant since = checkIns.requireWritable(events.getForUpdate(spaceId, eventId));

    List<DepartureResult> items = new ArrayList<>();
    for (CheckInTarget target : checkIns.targets(spaceId, eventId, request)) {
      items.add(
          leave(
              spaceId,
              eventId,
              actorId,
              target,
              request.method(),
              pickedUpBy,
              CheckInService.personKey(key, target.participantId()),
              since));
    }
    return new BatchResult<>(items);
  }

  /**
   * One person's departure after the event checks: same key → not submitted → already → not arrived
   * → record. A key used for another action or person is {@code 409 CONFLICT}. For a daily event
   * (#1305) {@code since} is the start of today: only today's arrival lets the person leave, and an
   * earlier day's departure is not "already".
   */
  private DepartureResult leave(
      UUID spaceId,
      UUID eventId,
      UUID actorId,
      CheckInTarget target,
      String method,
      String pickedUpBy,
      String key,
      Instant since) {
    CheckInParticipant participant =
        new CheckInParticipant(target.participantId(), target.name(), target.cohort());
    KeyedLog keyed = departures.findKeyedLog(spaceId, eventId, key).orElse(null);
    if (keyed != null) {
      if (!Departure.DEPARTED.equals(keyed.action())
          || !keyed.participantId().equals(target.participantId())) {
        throw new SceneException(ErrorCode.CONFLICT);
      }
      return new DepartureResult(
          Departure.DEPARTED, participant, current(spaceId, eventId, keyed.checkInId()));
    }
    if (!target.submitted()) {
      return new DepartureResult(CheckInService.NOT_SUBMITTED, participant, null);
    }
    Departure existing =
        departures.findByParticipant(spaceId, eventId, target.participantId()).orElse(null);
    if (existing != null && existing.departedSince(since)) {
      return new DepartureResult("ALREADY_DEPARTED", participant, existing);
    }
    boolean arrived =
        arrivals
            .findByParticipant(spaceId, eventId, target.participantId())
            .map(checkIn -> checkIn.checkedInSince(since))
            .orElse(false);
    if (!arrived) {
      return new DepartureResult(NOT_CHECKED_IN, participant, null);
    }
    Instant now = checkIns.now();
    UUID departureId;
    if (existing == null) {
      departureId = UUID.randomUUID();
      departures.insertDeparted(
          spaceId, eventId, departureId, target.participantId(), method, pickedUpBy, actorId, now);
    } else {
      departureId = existing.departureId();
      if (!departures.markDeparted(
          spaceId, eventId, departureId, method, pickedUpBy, actorId, now, since)) {
        throw new IllegalStateException("locked departure row changed");
      }
    }
    departures.saveLog(
        spaceId,
        eventId,
        departureId,
        target.participantId(),
        Departure.DEPARTED,
        method,
        pickedUpBy,
        null,
        key,
        actorId,
        now);
    audit(
        spaceId,
        eventId,
        actorId,
        AuditActions.DEPARTURE_RECORDED,
        departureId,
        target.participantId(),
        method,
        null,
        now);
    return new DepartureResult(
        Departure.DEPARTED, participant, current(spaceId, eventId, departureId));
  }

  @Transactional
  public DepartureCancelResult cancel(
      UUID actorId, UUID eventId, UUID departureId, String idempotencyKey, JsonNode body) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!checkIns.allows(opened, actorId, Permission.CHECKIN_WRITE)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    String key = CheckInService.requiredKey(idempotencyKey);
    String reason = CheckInService.optionalReason(body);
    UUID spaceId = opened.location().spaceId();
    Instant since = checkIns.requireWritable(events.getForUpdate(spaceId, eventId));

    Departure existing =
        departures
            .find(spaceId, eventId, departureId)
            .orElseThrow(() -> new SceneException(ErrorCode.RESOURCE_NOT_FOUND));
    KeyedLog keyed = departures.findKeyedLog(spaceId, eventId, key).orElse(null);
    if (keyed != null) {
      if (!Departure.CANCELLED.equals(keyed.action()) || !keyed.checkInId().equals(departureId)) {
        throw new SceneException(ErrorCode.CONFLICT);
      }
      return new DepartureCancelResult(Departure.CANCELLED, existing);
    }
    if (!existing.departed()) {
      return new DepartureCancelResult("ALREADY_CANCELLED", existing);
    }
    // 날마다 (#1305): an earlier day's departure stays in that day's history.
    if (existing.otherDay(since)) {
      throw new SceneException(
          ErrorCode.INVALID_STATE_TRANSITION, Map.of("reason", CheckInService.OTHER_DAY));
    }
    Instant now = checkIns.now();
    cancelRow(spaceId, eventId, existing, reason, key, actorId, now);
    return new DepartureCancelResult(Departure.CANCELLED, current(spaceId, eventId, departureId));
  }

  /**
   * Cancels the participant's departure when it is {@code DEPARTED}, for a server-side arrival
   * cancel ({@link WithdrawnCheckIns}): a departure never outlives its arrival. The caller holds
   * the event row lock.
   */
  void cancelWithArrival(
      UUID spaceId,
      UUID eventId,
      UUID participantId,
      UUID actorId,
      Instant at,
      String reason,
      String keyPrefix) {
    Departure current = departures.findByParticipant(spaceId, eventId, participantId).orElse(null);
    if (current == null || !current.departed()) {
      return;
    }
    cancelRow(spaceId, eventId, current, reason, keyPrefix + UUID.randomUUID(), actorId, at);
  }

  /** Whether the participant's departure is recorded now (an arrival cancel is refused then). */
  boolean departed(UUID spaceId, UUID eventId, UUID participantId) {
    return departures
        .findByParticipant(spaceId, eventId, participantId)
        .map(Departure::departed)
        .orElse(false);
  }

  private void cancelRow(
      UUID spaceId,
      UUID eventId,
      Departure row,
      String reason,
      String key,
      UUID actorId,
      Instant now) {
    if (!departures.markCancelled(spaceId, eventId, row.departureId(), reason, actorId, now)) {
      throw new IllegalStateException("locked departure row changed");
    }
    departures.saveLog(
        spaceId,
        eventId,
        row.departureId(),
        row.participantId(),
        Departure.CANCELLED,
        null,
        null,
        reason,
        key,
        actorId,
        now);
    audit(
        spaceId,
        eventId,
        actorId,
        AuditActions.DEPARTURE_CANCELLED,
        row.departureId(),
        row.participantId(),
        null,
        reason,
        now);
  }

  /**
   * 데려간 사람 (#1229): absent, null or blank is none; otherwise a string of at most {@link
   * #PICKED_UP_BY_MAX} characters after trimming ({@code 400} field {@code pickedUpBy}).
   */
  static String optionalPickedUpBy(JsonNode body) {
    JsonNode node = body == null || !body.isObject() ? null : body.get("pickedUpBy");
    if (node == null || node.isNull()) {
      return null;
    }
    if (!node.isString()) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "pickedUpBy"));
    }
    String value = node.asString().strip();
    if (value.codePointCount(0, value.length()) > PICKED_UP_BY_MAX) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "pickedUpBy"));
    }
    return value.isEmpty() ? null : value;
  }

  private Departure current(UUID spaceId, UUID eventId, UUID departureId) {
    return departures
        .find(spaceId, eventId, departureId)
        .orElseThrow(() -> new IllegalStateException("departure row is missing"));
  }

  private void audit(
      UUID spaceId,
      UUID eventId,
      UUID actorId,
      String action,
      UUID departureId,
      UUID participantId,
      String method,
      String reason,
      Instant at) {
    Map<String, Object> detail = new LinkedHashMap<>();
    detail.put("departureId", departureId.toString());
    detail.put("participantId", participantId.toString());
    detail.put("method", method);
    detail.put("reason", reason);
    auditLogs.save(spaceId, eventId, actorId, action, json.writeValueAsString(detail), at);
  }
}
