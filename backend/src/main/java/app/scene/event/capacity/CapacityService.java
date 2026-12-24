package app.scene.event.capacity;

import app.scene.common.audit.AuditActions;
import app.scene.common.audit.AuditLogRepository;
import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.permission.Permission;
import app.scene.common.permission.PermissionEvaluator;
import app.scene.event.capacity.mapper.CapacityMapper;
import app.scene.event.feed.FeedArea;
import app.scene.event.feed.ParticipantFeedVersions;
import app.scene.event.lifecycle.EventAccessGate;
import app.scene.event.lifecycle.EventLocation;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.lifecycle.EventRow;
import app.scene.event.notification.NotificationDraft;
import app.scene.event.notification.Notifications;
import app.scene.space.EventUserPermissionRepository;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;

/**
 * 정원과 대기 (DEC-158). An event without seats takes everyone as before: {@link #admit} answers {@code
 * SUBMITTED} and nothing else here runs. With seats, a new application is {@code SUBMITTED}
 * (seated) or {@code WAITING}, and every count, board, check-in and fee that reads {@code
 * SUBMITTED} leaves the waiting out.
 *
 * <p>The {@code event_capacities} row lock orders every seat decision, so two people applying for
 * the last seat at once are counted one after the other and the seats are never passed by
 * themselves. An operator who confirms someone may go past them on purpose.
 *
 * <p>{@code FIRST_COME} seats in order and lines up the rest; {@code LOTTERY} lines up everyone
 * with no place until the one draw; {@code MANUAL} lines up everyone until an operator confirms
 * them. After a withdraw, a raise of the seats, or the draw, {@link #fill} seats the next in line
 * while they fit ({@code FIRST_COME}, and {@code LOTTERY} once drawn). A family (the same Kakao
 * account or phone) is one unit in the draw and in {@link #fill}, so it is never split there.
 */
@Service
public class CapacityService {

  public static final int SEATS_MAX = 100_000;
  public static final String SUBMITTED = "SUBMITTED";
  public static final String WAITING = "WAITING";
  public static final String SEAT_CONFIRMED = "SEAT_CONFIRMED";

  private static final Set<String> METHODS =
      Set.of(CapacityRow.FIRST_COME, CapacityRow.LOTTERY, CapacityRow.MANUAL);

  private final EventAccessGate gate;
  private final EventRepository events;
  private final CapacityMapper capacities;
  private final EventUserPermissionRepository permissions;
  private final AuditLogRepository auditLogs;
  private final ParticipantFeedVersions feedVersions;
  private final Notifications notifications;
  private final Clock clock;
  private final Random random = new SecureRandom();

  public CapacityService(
      EventAccessGate gate,
      EventRepository events,
      CapacityMapper capacities,
      EventUserPermissionRepository permissions,
      AuditLogRepository auditLogs,
      ParticipantFeedVersions feedVersions,
      Notifications notifications,
      Clock clock) {
    this.gate = gate;
    this.events = events;
    this.capacities = capacities;
    this.permissions = permissions;
    this.auditLogs = auditLogs;
    this.feedVersions = feedVersions;
    this.notifications = notifications;
    this.clock = clock;
  }

  // ---- Seat decisions, in the caller's transaction ----

  /**
   * The status of a new application from a participant (a first submit, or applying again after a
   * withdraw). The participant row exists; a waiting person gets their place in line here. Without
   * seats this is {@code SUBMITTED} and reads only one row.
   */
  @Transactional(propagation = Propagation.MANDATORY)
  public String admit(UUID spaceId, UUID eventId, UUID participantId) {
    if (capacities.lock(spaceId, eventId) == null) {
      return SUBMITTED;
    }
    CapacityRow capacity = capacities.find(spaceId, eventId);
    if (capacity.automatic()
        && capacities.findWaiting(spaceId, eventId).isEmpty()
        && capacities.countConfirmed(spaceId, eventId) < capacity.seats()) {
      return SUBMITTED;
    }
    capacities.setRank(
        spaceId,
        eventId,
        participantId,
        capacity.beforeDraw() ? null : capacities.maxRank(spaceId, eventId) + 1);
    return WAITING;
  }

  /**
   * Seats the next in line while they fit, for {@code FIRST_COME} and a drawn {@code LOTTERY}. Call
   * after a seat comes free. A family that does not fit stops the line, so nobody passes it; an
   * operator can still confirm someone by hand.
   */
  @Transactional(propagation = Propagation.MANDATORY)
  public void fill(UUID spaceId, UUID eventId) {
    if (capacities.lock(spaceId, eventId) == null) {
      return;
    }
    CapacityRow capacity = capacities.find(spaceId, eventId);
    if (!capacity.automatic()) {
      return;
    }
    int free = capacity.seats() - capacities.countConfirmed(spaceId, eventId);
    List<UUID> seated = new ArrayList<>();
    for (List<WaitingRow> unit : units(ranked(capacities.findWaiting(spaceId, eventId)))) {
      if (unit.size() > free) {
        break;
      }
      for (WaitingRow person : unit) {
        seat(spaceId, eventId, person.participantId());
        seated.add(person.participantId());
      }
      free -= unit.size();
    }
    told(spaceId, eventId, seated);
  }

  /** A waiting person left the line (withdrawn): their place goes with them. */
  @Transactional(propagation = Propagation.MANDATORY)
  public void clearRank(UUID spaceId, UUID eventId, UUID participantId) {
    capacities.clearRank(spaceId, eventId, participantId);
  }

  // ---- Operator ----

  /** The settings, or null, with the counts. Needs {@code PARTICIPANT_READ}. */
  @Transactional(readOnly = true)
  public CapacityViews.State state(UUID actorId, UUID eventId) {
    UUID spaceId = open(actorId, eventId, Permission.PARTICIPANT_READ);
    return view(spaceId, eventId);
  }

  /**
   * Saves {@code seats} and {@code method} ({@code expectedVersion} is the version read, 0 before
   * the first save). Changing the method starts a lottery over (not drawn). People waiting with no
   * place get one in the order they applied unless it is a lottery not drawn yet, and the line
   * moves when the method seats by itself. Needs {@code PARTICIPANT_WRITE}.
   */
  @Transactional
  public CapacityViews.State save(UUID actorId, UUID eventId, JsonNode body) {
    UUID spaceId = open(actorId, eventId, Permission.PARTICIPANT_WRITE);
    if (body == null || !body.isObject()) {
      throw invalid("seats");
    }
    int seats = seats(body.get("seats"));
    String method = method(body.get("method"));
    int expected = version(body.get("expectedVersion"));
    lockWritable(spaceId, eventId);
    capacities.lock(spaceId, eventId);
    CapacityRow stored = capacities.find(spaceId, eventId);
    int current = stored == null ? 0 : stored.version();
    if (current != expected) {
      throw new SceneException(ErrorCode.CONCURRENT_MODIFICATION, Map.of("version", current));
    }
    if (stored != null && stored.seats() == seats && stored.method().equals(method)) {
      return view(spaceId, eventId);
    }
    Instant now = now();
    boolean keepDraw = stored != null && stored.method().equals(method);
    capacities.upsert(spaceId, eventId, seats, method, keepDraw, current + 1, actorId, now);
    CapacityRow saved = capacities.find(spaceId, eventId);
    if (!saved.beforeDraw()) {
      long rank = capacities.maxRank(spaceId, eventId);
      for (WaitingRow person : capacities.findWaiting(spaceId, eventId)) {
        if (person.waitRank() == null) {
          capacities.setRank(spaceId, eventId, person.participantId(), ++rank);
        }
      }
    }
    fill(spaceId, eventId);
    feedVersions.bump(spaceId, eventId, FeedArea.HOME);
    auditLogs.save(
        spaceId,
        eventId,
        actorId,
        AuditActions.CAPACITY_UPDATED,
        "{\"seats\":" + seats + ",\"method\":\"" + method + "\",\"version\":" + (current + 1) + "}",
        now);
    return view(spaceId, eventId);
  }

  /** Takes the seats away: everyone waiting is seated, as with no seats at all. */
  @Transactional
  public CapacityViews.State remove(UUID actorId, UUID eventId, int expectedVersion) {
    UUID spaceId = open(actorId, eventId, Permission.PARTICIPANT_WRITE);
    lockWritable(spaceId, eventId);
    if (capacities.lock(spaceId, eventId) == null) {
      return view(spaceId, eventId);
    }
    CapacityRow stored = capacities.find(spaceId, eventId);
    if (stored.version() != expectedVersion) {
      throw new SceneException(
          ErrorCode.CONCURRENT_MODIFICATION, Map.of("version", stored.version()));
    }
    List<UUID> seated = new ArrayList<>();
    for (WaitingRow person : capacities.findWaiting(spaceId, eventId)) {
      seat(spaceId, eventId, person.participantId());
      seated.add(person.participantId());
    }
    capacities.delete(spaceId, eventId);
    told(spaceId, eventId, seated);
    feedVersions.bump(spaceId, eventId, FeedArea.HOME);
    auditLogs.save(
        spaceId,
        eventId,
        actorId,
        AuditActions.CAPACITY_REMOVED,
        "{\"seated\":" + seated.size() + "}",
        now());
    return view(spaceId, eventId);
  }

  /**
   * The one draw of a {@code LOTTERY}. Families are shuffled with a secure random source; in that
   * order each family that fits the free seats is seated, and the rest line up in the same order (a
   * family together). Who drew and when stays on the row. {@code INVALID_STATE_TRANSITION} when the
   * method is not a lottery ({@code reason: NOT_LOTTERY}) or it was drawn ({@code ALREADY_DRAWN}).
   */
  @Transactional
  public CapacityViews.State draw(UUID actorId, UUID eventId) {
    UUID spaceId = open(actorId, eventId, Permission.PARTICIPANT_WRITE);
    lockWritable(spaceId, eventId);
    if (capacities.lock(spaceId, eventId) == null) {
      throw new SceneException(ErrorCode.INVALID_STATE_TRANSITION, Map.of("reason", "NOT_LOTTERY"));
    }
    CapacityRow capacity = capacities.find(spaceId, eventId);
    if (!CapacityRow.LOTTERY.equals(capacity.method())) {
      throw new SceneException(ErrorCode.INVALID_STATE_TRANSITION, Map.of("reason", "NOT_LOTTERY"));
    }
    if (capacity.drawnAt() != null) {
      throw new SceneException(
          ErrorCode.INVALID_STATE_TRANSITION, Map.of("reason", "ALREADY_DRAWN"));
    }
    List<List<WaitingRow>> families = units(capacities.findWaiting(spaceId, eventId));
    Collections.shuffle(families, random);
    int free = Math.max(0, capacity.seats() - capacities.countConfirmed(spaceId, eventId));
    List<UUID> seated = new ArrayList<>();
    long rank = 0;
    for (List<WaitingRow> family : families) {
      if (family.size() <= free) {
        for (WaitingRow person : family) {
          seat(spaceId, eventId, person.participantId());
          seated.add(person.participantId());
        }
        free -= family.size();
      } else {
        for (WaitingRow person : family) {
          capacities.setRank(spaceId, eventId, person.participantId(), ++rank);
        }
      }
    }
    Instant now = now();
    capacities.markDrawn(spaceId, eventId, actorId, now);
    told(spaceId, eventId, seated);
    feedVersions.bump(spaceId, eventId, FeedArea.HOME);
    auditLogs.save(
        spaceId,
        eventId,
        actorId,
        AuditActions.CAPACITY_DRAWN,
        "{\"seats\":"
            + capacity.seats()
            + ",\"seated\":"
            + seated.size()
            + ",\"waiting\":"
            + rank
            + "}",
        now);
    return view(spaceId, eventId);
  }

  /**
   * An operator seats one waiting person (확정하기, or 미리 확정 before a draw), past the seats if they
   * choose. {@code ALREADY_CONFIRMED} as the result when the person holds a seat already.
   */
  @Transactional
  public CapacityViews.Confirmed confirm(UUID actorId, UUID eventId, UUID participantId) {
    UUID spaceId = open(actorId, eventId, Permission.PARTICIPANT_WRITE);
    lockWritable(spaceId, eventId);
    capacities.lock(spaceId, eventId);
    boolean waiting =
        capacities.findWaiting(spaceId, eventId).stream()
            .anyMatch(person -> person.participantId().equals(participantId));
    if (!waiting) {
      return new CapacityViews.Confirmed("ALREADY_CONFIRMED", participantId);
    }
    seat(spaceId, eventId, participantId);
    told(spaceId, eventId, List.of(participantId));
    auditLogs.save(
        spaceId,
        eventId,
        actorId,
        AuditActions.SEAT_CONFIRMED,
        "{\"participantId\":\"" + participantId + "\"}",
        now());
    return new CapacityViews.Confirmed("CONFIRMED", participantId);
  }

  // ---- Reads for other screens ----

  /** The waiting people in line, with their place (1 first) or null before a draw. */
  @Transactional(readOnly = true)
  public List<CapacityViews.Waiting> waiting(UUID spaceId, UUID eventId) {
    List<WaitingRow> rows = capacities.findWaiting(spaceId, eventId);
    Map<String, Integer> familySizes = new LinkedHashMap<>();
    for (WaitingRow row : rows) {
      familySizes.merge(row.familyKey(), 1, Integer::sum);
    }
    List<CapacityViews.Waiting> list = new ArrayList<>();
    int place = 0;
    for (WaitingRow row : rows) {
      Integer position = row.waitRank() == null ? null : ++place;
      list.add(
          new CapacityViews.Waiting(
              row.applicationId(),
              row.participantId(),
              row.name(),
              row.appliedAt(),
              position,
              familySizes.get(row.familyKey())));
    }
    return list;
  }

  /**
   * The seat the participant sees, or null when they hold one or the event has no seats. {@code
   * position} is their place in line (1 first), null before a draw or when operators choose.
   */
  @Transactional(readOnly = true)
  public CapacityViews.ParticipantSeat seatOf(UUID spaceId, UUID eventId, UUID participantId) {
    return seatsOf(spaceId, eventId, Set.of(participantId)).get(participantId);
  }

  /** {@link #seatOf} for several people (a family) in one read; only waiting people are keys. */
  @Transactional(readOnly = true)
  public Map<UUID, CapacityViews.ParticipantSeat> seatsOf(
      UUID spaceId, UUID eventId, Collection<UUID> participantIds) {
    Map<UUID, CapacityViews.ParticipantSeat> seats = new LinkedHashMap<>();
    List<WaitingRow> rows = capacities.findWaiting(spaceId, eventId);
    if (rows.isEmpty()) {
      return seats;
    }
    CapacityRow capacity = capacities.find(spaceId, eventId);
    String method = capacity == null ? CapacityRow.MANUAL : capacity.method();
    boolean beforeDraw = capacity != null && capacity.beforeDraw();
    int place = 0;
    for (WaitingRow row : rows) {
      if (row.waitRank() != null) {
        place++;
      }
      if (participantIds.contains(row.participantId())) {
        Integer position =
            row.waitRank() == null || CapacityRow.MANUAL.equals(method) ? null : place;
        seats.put(
            row.participantId(),
            new CapacityViews.ParticipantSeat(WAITING, method, beforeDraw, position));
      }
    }
    return seats;
  }

  /**
   * What the apply page tells before submit: null when a new applicant is seated now, {@code WAIT}
   * when they would line up, {@code LOTTERY} before the draw, {@code MANUAL} when operators choose.
   */
  @Transactional(readOnly = true)
  public String admission(UUID spaceId, UUID eventId) {
    CapacityRow capacity = capacities.find(spaceId, eventId);
    if (capacity == null) {
      return null;
    }
    if (capacity.beforeDraw()) {
      return CapacityRow.LOTTERY;
    }
    if (CapacityRow.MANUAL.equals(capacity.method())) {
      return CapacityRow.MANUAL;
    }
    boolean seatNow =
        capacities.findWaiting(spaceId, eventId).isEmpty()
            && capacities.countConfirmed(spaceId, eventId) < capacity.seats();
    return seatNow ? null : "WAIT";
  }

  // ---- Helpers ----

  private CapacityViews.State view(UUID spaceId, UUID eventId) {
    CapacityRow row = capacities.find(spaceId, eventId);
    int confirmed = capacities.countConfirmed(spaceId, eventId);
    List<WaitingRow> waiting = capacities.findWaiting(spaceId, eventId);
    return new CapacityViews.State(
        row == null
            ? null
            : new CapacityViews.Settings(
                row.seats(),
                row.method(),
                row.drawnAt() == null
                    ? null
                    : new CapacityViews.Draw(row.drawnAt(), row.drawnByName()),
                row.version()),
        confirmed,
        waiting.size());
  }

  /** The seat itself; a concurrent edit that moved the current row is read again once. */
  private void seat(UUID spaceId, UUID eventId, UUID participantId) {
    if (capacities.seat(spaceId, eventId, participantId) == 0
        && capacities.seat(spaceId, eventId, participantId) == 0) {
      throw new SceneException(
          ErrorCode.CONCURRENT_MODIFICATION, Map.of("participantId", participantId.toString()));
    }
    capacities.clearRank(spaceId, eventId, participantId);
  }

  private void told(UUID spaceId, UUID eventId, List<UUID> seated) {
    if (seated.isEmpty()) {
      return;
    }
    notifications.toParticipants(
        spaceId,
        eventId,
        seated,
        new NotificationDraft(SEAT_CONFIRMED, "EVENT", eventId, "자리가 확정됐어요", null, true));
    feedVersions.bump(spaceId, eventId, FeedArea.HOME);
  }

  private static List<WaitingRow> ranked(List<WaitingRow> rows) {
    return rows.stream().filter(row -> row.waitRank() != null).toList();
  }

  /**
   * People grouped by family in line order: a family stands where its first person stands, so a
   * family that applied one by one moves as one.
   */
  static List<List<WaitingRow>> units(List<WaitingRow> rows) {
    Map<String, List<WaitingRow>> byFamily = new LinkedHashMap<>();
    for (WaitingRow row : rows) {
      byFamily.computeIfAbsent(row.familyKey(), key -> new ArrayList<>()).add(row);
    }
    return new ArrayList<>(byFamily.values());
  }

  private UUID open(UUID actorId, UUID eventId, Permission permission) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!allows(opened, actorId, permission)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    return opened.location().spaceId();
  }

  /** The event row lock, as withdraws and group writes take it. DRAFT and ACTIVE only. */
  private void lockWritable(UUID spaceId, UUID eventId) {
    EventRow event = events.getForUpdate(spaceId, eventId);
    switch (event.lifecycleStatus()) {
      case "DRAFT", "ACTIVE" -> {}
      case "ENDED" -> throw new SceneException(ErrorCode.EVENT_ENDED);
      case "ARCHIVED" -> throw new SceneException(ErrorCode.EVENT_ARCHIVED);
      default ->
          throw new SceneException(
              ErrorCode.INVALID_STATE_TRANSITION, Map.of("eventStatus", event.lifecycleStatus()));
    }
  }

  private boolean allows(EventAccessGate.Opened opened, UUID actorId, Permission permission) {
    if (opened.eventRole() == null) {
      return false;
    }
    EventLocation location = opened.location();
    String effect =
        permissions
            .findEffect(location.spaceId(), location.id(), actorId, permission.name())
            .orElse(null);
    return PermissionEvaluator.allows(
        permission, opened.eventRole(), opened.authorityEnded(), effect);
  }

  private Instant now() {
    return clock.instant().truncatedTo(ChronoUnit.MICROS);
  }

  private static int seats(JsonNode node) {
    if (node == null
        || !node.isIntegralNumber()
        || !node.canConvertToInt()
        || node.asInt() < 1
        || node.asInt() > SEATS_MAX) {
      throw invalid("seats");
    }
    return node.asInt();
  }

  private static String method(JsonNode node) {
    if (node == null || !node.isString() || !METHODS.contains(node.asString())) {
      throw invalid("method");
    }
    return node.asString();
  }

  private static int version(JsonNode node) {
    if (node == null || !node.isIntegralNumber() || !node.canConvertToInt() || node.asInt() < 0) {
      throw invalid("expectedVersion");
    }
    return node.asInt();
  }

  private static SceneException invalid(String field) {
    return new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", field));
  }
}
