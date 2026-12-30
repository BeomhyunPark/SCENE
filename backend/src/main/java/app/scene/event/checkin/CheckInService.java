package app.scene.event.checkin;

import app.scene.common.audit.AuditActions;
import app.scene.common.audit.AuditLogRepository;
import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.permission.Permission;
import app.scene.common.permission.PermissionEvaluator;
import app.scene.common.web.ItemPage;
import app.scene.common.web.PageRequest;
import app.scene.event.application.ArrivalRoster;
import app.scene.event.application.ArrivalStatus;
import app.scene.event.lifecycle.EventAccessGate;
import app.scene.event.lifecycle.EventLocation;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.lifecycle.EventRow;
import app.scene.event.room.RoomDesk;
import app.scene.space.EventUserPermissionRepository;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Arrival check-in (#282, DEC-071, api.md "체크인"). Reads need effective {@code EVENT_READ} or an
 * active space owner or admin. Check-in, cancel, and one participant's history need effective
 * {@code CHECKIN_WRITE}. The order is 404 → 403 → 400 → 409 state (status, then the event days,
 * #901) → 404 target → same key → 409 eligibility → result. Writes lock the event row, so two
 * operators on the same participant serialize and the later one sees {@code ALREADY_CHECKED_IN}.
 * Each write adds a history row and an audit row in the same transaction. Names, phones, and the QR
 * value never go to audit or logs.
 *
 * <p>The summary and every roster item carry the arrival standing (E4 #456, DEC-089 Follow-up) from
 * {@link ArrivalRoster}: the meal counts' inputs and cursor, so {@code OVERDUE} is the next meal's
 * "아직 안 옴". The roster's {@code arrival} filter reads every matching row, then pages in memory. The
 * arrival standing and departures are read for the whole event, since the filters and the summary
 * counts need everyone; the room and lodging are read for the returned page only.
 */
@Service
public class CheckInService {

  public static final int KEY_MAX = 100;
  public static final int REASON_MAX = 200;
  public static final int Q_MAX = 50;

  /** Most people in one batch (DEC-135): a whole 조 or a page of the roster. */
  public static final int BATCH_MAX = 200;

  /** A batch item's result for a person with no {@code SUBMITTED} application. */
  static final String NOT_SUBMITTED = "APPLICATION_NOT_SUBMITTED";

  /** A cancel of a daily event's arrival recorded on an earlier day (#1305). */
  static final String OTHER_DAY = "OTHER_DAY";

  static final String QR = "QR";
  static final String MANUAL = "MANUAL";

  private static final String KEY_FIELD = "Idempotency-Key";
  private static final Pattern PHONE_LAST4 = Pattern.compile("[0-9]{4}");

  private final EventAccessGate gate;
  private final EventRepository events;
  private final CheckInRepository checkIns;
  private final CheckInCodes codes;
  private final RoomDesk roomDesk;
  private final EventUserPermissionRepository permissions;
  private final AuditLogRepository auditLogs;
  private final ArrivalRoster arrivals;
  private final DepartureRepository departures;
  private final FamilyCheckIns families;
  private final JsonMapper json;
  private final Clock clock;

  public CheckInService(
      EventAccessGate gate,
      EventRepository events,
      CheckInRepository checkIns,
      CheckInCodes codes,
      RoomDesk roomDesk,
      EventUserPermissionRepository permissions,
      AuditLogRepository auditLogs,
      ArrivalRoster arrivals,
      DepartureRepository departures,
      FamilyCheckIns families,
      JsonMapper json,
      Clock clock) {
    this.gate = gate;
    this.events = events;
    this.checkIns = checkIns;
    this.codes = codes;
    this.roomDesk = roomDesk;
    this.permissions = permissions;
    this.auditLogs = auditLogs;
    this.arrivals = arrivals;
    this.departures = departures;
    this.families = families;
    this.json = json;
    this.clock = clock;
  }

  @Transactional(readOnly = true)
  public CheckInSummary summary(UUID actorId, UUID eventId) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!mayRead(opened, actorId)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    UUID spaceId = opened.location().spaceId();
    EventRow event =
        events
            .find(spaceId, eventId)
            .orElseThrow(() -> new SceneException(ErrorCode.RESOURCE_NOT_FOUND));
    Instant now = clock.instant();
    Instant since = CheckInDay.since(event, now);
    CheckInCounts counts = checkIns.counts(spaceId, eventId, since);
    ArrivalRoster.Snapshot snapshot = arrivals.read(spaceId, eventId, event.zone(), readTime());
    CheckInSummary.Arrival arrival =
        snapshot.slotted()
            ? new CheckInSummary.Arrival(
                snapshot.asOf(),
                snapshot.nextMeal(),
                snapshot.counts().get(ArrivalStatus.OVERDUE),
                snapshot.counts().get(ArrivalStatus.COMING),
                snapshot.counts().get(ArrivalStatus.PASSED),
                snapshot.counts().get(ArrivalStatus.UNKNOWN))
            : null;
    return new CheckInSummary(
        event.lifecycleStatus(),
        CheckInDay.opensOn(event, now),
        CheckInDay.block(event, now),
        counts.total(),
        counts.checkedIn(),
        counts.total() - counts.checkedIn(),
        arrival,
        departureCounts(spaceId, eventId, snapshot, since),
        CheckInDay.day(event, now));
  }

  @Transactional(readOnly = true)
  public ItemPage<RosterItem> roster(
      UUID actorId,
      UUID eventId,
      String q,
      String checkedIn,
      String arrival,
      String departure,
      Integer page,
      Integer size) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!mayRead(opened, actorId)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    PageRequest request = PageRequest.of(page, size);
    String text = searchText(q);
    Boolean filter = checkedInFilter(checkedIn);
    ArrivalStatus wanted = arrivalFilter(arrival);
    String leaving = departureFilter(departure);
    boolean phoneVisible = allows(opened, actorId, Permission.CHECKIN_WRITE);
    boolean byPhone = phoneVisible && text != null && PHONE_LAST4.matcher(text).matches();
    UUID spaceId = opened.location().spaceId();
    ArrivalRoster.Snapshot snapshot =
        arrivals.read(spaceId, eventId, opened.location().zone(), readTime());
    Instant at = clock.instant();
    Instant since = since(spaceId, eventId, at);
    Map<UUID, Departure> departed = departures.byParticipant(spaceId, eventId, since);
    long total;
    List<RosterRow> rows;
    if (wanted == null && leaving == null) {
      total = checkIns.countRoster(spaceId, eventId, text, byPhone, filter, since);
      rows = checkIns.roster(spaceId, eventId, text, byPhone, filter, since, request);
    } else {
      List<RosterRow> matching = new ArrayList<>();
      for (RosterRow row : checkIns.rosterAll(spaceId, eventId, text, byPhone, filter, since)) {
        ArrivalRoster.Arrival standing = snapshot.of(row.participantId());
        if (wanted != null && (standing == null || standing.status() != wanted)) {
          continue;
        }
        if (leaving != null) {
          RosterDeparture standingOut = departureOf(row, departed, snapshot, at, since);
          if (standingOut == null || !leaving.equals(standingOut.status())) {
            continue;
          }
        }
        matching.add(row);
      }
      total = matching.size();
      int from = (int) Math.min(request.offset(), matching.size());
      rows = matching.subList(from, Math.min(from + request.size(), matching.size()));
    }
    // Rooms and lodging for this page's people only (#1167); filters and counts never read them.
    RoomDesk.Stays stays =
        roomDesk.of(spaceId, eventId, rows.stream().map(RosterRow::participantId).toList());
    List<RosterItem> items = new ArrayList<>();
    for (RosterRow row : rows) {
      RosterItem.Brief brief =
          row.checkInId() == null
              ? null
              : new RosterItem.Brief(
                  row.checkInId(),
                  row.status(),
                  row.method(),
                  row.checkedInAt(),
                  row.checkedInByDisplayName());
      RoomDesk.Stay stay = stays.of(row.participantId());
      items.add(
          new RosterItem(
              row.participantId(),
              row.applicationId(),
              row.name(),
              row.cohort(),
              phoneVisible ? row.phoneLast4() : null,
              brief,
              CheckInRoom.of(stay),
              stay.lodging(),
              snapshot.of(row.participantId()),
              departureOf(row, departed, snapshot, at, since),
              phoneVisible ? snapshot.allergyOf(row.participantId()) : null,
              phoneVisible ? snapshot.guardianOf(row.participantId()) : null));
    }
    return ItemPage.of(items, request, total);
  }

  /**
   * Everyone on the roster at once, without phone, allergy or guardian, for AI에게 묻기 (DEC-193). The
   * same access and the same standing as {@link #roster}.
   */
  @Transactional(readOnly = true)
  public List<Standing> standings(UUID actorId, UUID eventId) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!mayRead(opened, actorId)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    UUID spaceId = opened.location().spaceId();
    ArrivalRoster.Snapshot snapshot =
        arrivals.read(spaceId, eventId, opened.location().zone(), readTime());
    Instant now = clock.instant();
    Instant since = since(spaceId, eventId, now);
    Map<UUID, Departure> departed = departures.byParticipant(spaceId, eventId, since);
    List<Standing> out = new ArrayList<>();
    for (RosterRow row : checkIns.rosterAll(spaceId, eventId, null, false, null, since)) {
      ArrivalRoster.Arrival arrival = snapshot.of(row.participantId());
      RosterDeparture departure = departureOf(row, departed, snapshot, now, since);
      out.add(
          new Standing(
              row.participantId(),
              row.applicationId(),
              row.name(),
              row.cohort(),
              CheckIn.CHECKED_IN.equals(row.status()),
              arrival != null && arrival.status() == ArrivalStatus.COMING,
              departure != null && RosterDeparture.DEPARTED.equals(departure.status())));
    }
    return out;
  }

  /**
   * One person at the desk. {@code coming}: not here yet and not due yet (도착 예정); {@code left}:
   * gone home.
   */
  public record Standing(
      UUID participantId,
      UUID applicationId,
      String name,
      String cohort,
      boolean arrived,
      boolean coming,
      boolean left) {}

  @Transactional(readOnly = true)
  public ItemPage<CheckInLogItem> logs(
      UUID actorId, UUID eventId, String participantId, Integer page, Integer size) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!allows(opened, actorId, Permission.CHECKIN_WRITE)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    UUID participant = requiredUuid(participantId, "participantId");
    PageRequest request = PageRequest.of(page, size);
    UUID spaceId = opened.location().spaceId();
    if (checkIns.findTarget(spaceId, eventId, participant).isEmpty()) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    long total = checkIns.countLogs(spaceId, eventId, participant);
    return ItemPage.of(checkIns.logs(spaceId, eventId, participant, request), request, total);
  }

  @Transactional
  public CheckInResult checkIn(UUID actorId, UUID eventId, String idempotencyKey, JsonNode body) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!allows(opened, actorId, Permission.CHECKIN_WRITE)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    String key = requiredKey(idempotencyKey);
    Request request = checkInRequest(body);
    UUID spaceId = opened.location().spaceId();
    Instant since = requireWritable(events.getForUpdate(spaceId, eventId));

    CheckInTarget target = target(spaceId, eventId, request);
    Arrival arrival = arrive(spaceId, eventId, actorId, target, request.method(), key, since);
    if (NOT_SUBMITTED.equals(arrival.result())) {
      throw new SceneException(ErrorCode.INVALID_STATE_TRANSITION, Map.of("reason", NOT_SUBMITTED));
    }
    return result(spaceId, eventId, arrival.result(), target, arrival.checkIn());
  }

  /**
   * Several people at once (DEC-135, #1242): a family QR or the desk's selection. The same
   * permission, body checks, event state and lock as one check-in; then each person is judged like
   * one check-in under its own key derived from {@code Idempotency-Key} ({@link #personKey}), so a
   * resend replays every person and the history and audit rows are one per person as before. A
   * person who cannot arrive is a result ({@code APPLICATION_NOT_SUBMITTED}, no {@code checkIn}),
   * not an error, so one withdrawn child does not stop the others.
   */
  @Transactional
  public BatchResult<CheckInResult> checkInBatch(
      UUID actorId, UUID eventId, String idempotencyKey, JsonNode body) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!allows(opened, actorId, Permission.CHECKIN_WRITE)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    String key = requiredKey(idempotencyKey);
    BatchRequest request = batchRequest(body);
    UUID spaceId = opened.location().spaceId();
    Instant since = requireWritable(events.getForUpdate(spaceId, eventId));

    List<CheckInTarget> targets = targets(spaceId, eventId, request);
    RoomDesk.Stays stays =
        roomDesk.of(spaceId, eventId, targets.stream().map(CheckInTarget::participantId).toList());
    List<CheckInResult> items = new ArrayList<>();
    for (CheckInTarget target : targets) {
      Arrival arrival =
          arrive(
              spaceId,
              eventId,
              actorId,
              target,
              request.method(),
              personKey(key, target.participantId()),
              since);
      RoomDesk.Stay stay = stays.of(target.participantId());
      items.add(
          new CheckInResult(
              arrival.result(),
              participant(target),
              arrival.checkIn(),
              CheckInRoom.of(stay),
              stay.lodging()));
    }
    return new BatchResult<>(items);
  }

  /**
   * One person's arrival after the event checks: same key → not submitted → already → record. A key
   * used for another action or person is {@code 409 CONFLICT}. For a daily event (#1305) {@code
   * since} is the start of today: an arrival of an earlier day is not "already", and today's record
   * reuses its row.
   */
  private Arrival arrive(
      UUID spaceId,
      UUID eventId,
      UUID actorId,
      CheckInTarget target,
      String method,
      String key,
      Instant since) {
    KeyedLog keyed = checkIns.findKeyedLog(spaceId, eventId, key).orElse(null);
    if (keyed != null) {
      if (!CheckIn.CHECKED_IN.equals(keyed.action())
          || !keyed.participantId().equals(target.participantId())) {
        throw new SceneException(ErrorCode.CONFLICT);
      }
      return new Arrival(CheckIn.CHECKED_IN, current(spaceId, eventId, keyed.checkInId()));
    }
    if (!target.submitted()) {
      return new Arrival(NOT_SUBMITTED, null);
    }

    CheckIn existing =
        checkIns.findByParticipant(spaceId, eventId, target.participantId()).orElse(null);
    if (existing != null && existing.checkedInSince(since)) {
      return new Arrival("ALREADY_CHECKED_IN", existing);
    }
    Instant now = now();
    UUID checkInId;
    if (existing == null) {
      checkInId = UUID.randomUUID();
      checkIns.insertCheckedIn(
          spaceId, eventId, checkInId, target.participantId(), method, actorId, now);
    } else {
      checkInId = existing.checkInId();
      if (!checkIns.markCheckedIn(spaceId, eventId, checkInId, method, actorId, now, since)) {
        throw new IllegalStateException("locked check-in row changed");
      }
    }
    checkIns.saveLog(
        spaceId,
        eventId,
        checkInId,
        target.participantId(),
        CheckIn.CHECKED_IN,
        method,
        null,
        key,
        actorId,
        now);
    audit(
        spaceId,
        eventId,
        actorId,
        AuditActions.CHECKIN_CREATED,
        checkInId,
        target.participantId(),
        method,
        null,
        now);
    return new Arrival(CheckIn.CHECKED_IN, current(spaceId, eventId, checkInId));
  }

  @Transactional
  public CancelResult cancel(
      UUID actorId, UUID eventId, UUID checkInId, String idempotencyKey, JsonNode body) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!allows(opened, actorId, Permission.CHECKIN_WRITE)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    String key = requiredKey(idempotencyKey);
    String reason = optionalReason(body);
    UUID spaceId = opened.location().spaceId();
    Instant since = requireWritable(events.getForUpdate(spaceId, eventId));

    CheckIn existing =
        checkIns
            .find(spaceId, eventId, checkInId)
            .orElseThrow(() -> new SceneException(ErrorCode.RESOURCE_NOT_FOUND));
    KeyedLog keyed = checkIns.findKeyedLog(spaceId, eventId, key).orElse(null);
    if (keyed != null) {
      if (!CheckIn.CANCELLED.equals(keyed.action()) || !keyed.checkInId().equals(checkInId)) {
        throw new SceneException(ErrorCode.CONFLICT);
      }
      return new CancelResult(CheckIn.CANCELLED, existing);
    }
    if (!existing.checkedIn()) {
      return new CancelResult("ALREADY_CANCELLED", existing);
    }
    // 날마다 (#1305): an earlier day's arrival stays in that day's history; only today's is cancelled.
    if (existing.otherDay(since)) {
      throw new SceneException(ErrorCode.INVALID_STATE_TRANSITION, Map.of("reason", OTHER_DAY));
    }
    // A departure never outlives its arrival (#964, DEC-117): the desk cancels the departure first.
    if (departures
        .findByParticipant(spaceId, eventId, existing.participantId())
        .map(departure -> departure.departedSince(since))
        .orElse(false)) {
      throw new SceneException(ErrorCode.INVALID_STATE_TRANSITION, Map.of("reason", "DEPARTED"));
    }
    Instant now = now();
    if (!checkIns.markCancelled(spaceId, eventId, checkInId, reason, actorId, now)) {
      throw new IllegalStateException("locked check-in row changed");
    }
    checkIns.saveLog(
        spaceId,
        eventId,
        checkInId,
        existing.participantId(),
        CheckIn.CANCELLED,
        null,
        reason,
        key,
        actorId,
        now);
    audit(
        spaceId,
        eventId,
        actorId,
        AuditActions.CHECKIN_CANCELLED,
        checkInId,
        existing.participantId(),
        null,
        reason,
        now);
    return new CancelResult(CheckIn.CANCELLED, current(spaceId, eventId, checkInId));
  }

  CheckInTarget target(UUID spaceId, UUID eventId, Request request) {
    if (MANUAL.equals(request.method())) {
      return checkIns
          .findTarget(spaceId, eventId, request.participantId())
          .orElseThrow(() -> new SceneException(ErrorCode.RESOURCE_NOT_FOUND));
    }
    UUID participantId =
        codes
            .participantOf(request.code())
            .orElseThrow(() -> new SceneException(ErrorCode.RESOURCE_NOT_FOUND));
    CheckInTarget target =
        checkIns
            .findTarget(spaceId, eventId, participantId)
            .orElseThrow(() -> new SceneException(ErrorCode.RESOURCE_NOT_FOUND));
    if (!codes.matches(request.code(), eventId, participantId)) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    return target;
  }

  /**
   * The people of a batch, in order: a family QR's family, one person's QR, or the selected ids
   * (each must be a participant of the event, else {@code 404} and nothing is written).
   */
  List<CheckInTarget> targets(UUID spaceId, UUID eventId, BatchRequest request) {
    if (QR.equals(request.method())) {
      if (CheckInCodes.isFamily(request.code())) {
        return families.targets(spaceId, eventId, request.code());
      }
      return List.of(target(spaceId, eventId, new Request(QR, request.code(), null)));
    }
    List<CheckInTarget> targets = new ArrayList<>();
    for (UUID participantId : request.participantIds()) {
      targets.add(
          checkIns
              .findTarget(spaceId, eventId, participantId)
              .orElseThrow(() -> new SceneException(ErrorCode.RESOURCE_NOT_FOUND)));
    }
    return targets;
  }

  /**
   * The key of one person in a batch: {@code B1:} + base64url(SHA-256 of the request key) + {@code
   * :} + participant id, 83 characters, within the stored 100. The same request key gives the same
   * person keys, so a resend is a replay for each person.
   */
  static String personKey(String key, UUID participantId) {
    try {
      byte[] digest =
          MessageDigest.getInstance("SHA-256").digest(key.getBytes(StandardCharsets.UTF_8));
      return "B1:"
          + Base64.getUrlEncoder().withoutPadding().encodeToString(digest)
          + ":"
          + participantId;
    } catch (NoSuchAlgorithmException unavailable) {
      throw new IllegalStateException("SHA-256 is unavailable", unavailable);
    }
  }

  private CheckIn current(UUID spaceId, UUID eventId, UUID checkInId) {
    return checkIns
        .find(spaceId, eventId, checkInId)
        .orElseThrow(() -> new IllegalStateException("check-in row is missing"));
  }

  /** A check-in result with the published room (G5 #460) for the desk to say right away. */
  private CheckInResult result(
      UUID spaceId, UUID eventId, String result, CheckInTarget target, CheckIn checkIn) {
    RoomDesk.Stay stay =
        roomDesk.of(spaceId, eventId, List.of(target.participantId())).of(target.participantId());
    return new CheckInResult(
        result, participant(target), checkIn, CheckInRoom.of(stay), stay.lodging());
  }

  private static CheckInParticipant participant(CheckInTarget target) {
    return new CheckInParticipant(target.participantId(), target.name(), target.cohort());
  }

  private void audit(
      UUID spaceId,
      UUID eventId,
      UUID actorId,
      String action,
      UUID checkInId,
      UUID participantId,
      String method,
      String reason,
      Instant at) {
    Map<String, Object> detail = new LinkedHashMap<>();
    detail.put("checkInId", checkInId.toString());
    detail.put("participantId", participantId.toString());
    detail.put("method", method);
    detail.put("reason", reason);
    auditLogs.save(spaceId, eventId, actorId, action, json.writeValueAsString(detail), at);
  }

  /**
   * ACTIVE, and within the event days (#901). Refused like a withdrawn applicant: {@code 409
   * INVALID_STATE_TRANSITION} with a {@code reason}, plus the start date the screen names. Returns
   * {@link CheckInDay#since}: the start of today for a daily event (#1305), null otherwise.
   */
  Instant requireWritable(EventRow event) {
    switch (event.lifecycleStatus()) {
      case "ACTIVE" -> {}
      case "ENDED" -> throw new SceneException(ErrorCode.EVENT_ENDED);
      case "ARCHIVED" -> throw new SceneException(ErrorCode.EVENT_ARCHIVED);
      default ->
          throw new SceneException(
              ErrorCode.INVALID_STATE_TRANSITION, Map.of("eventStatus", event.lifecycleStatus()));
    }
    Instant at = clock.instant();
    String block = CheckInDay.block(event, at);
    if (block == null) {
      return CheckInDay.since(event, at);
    }
    Map<String, Object> details = new LinkedHashMap<>();
    details.put("reason", block);
    if (CheckInDay.BEFORE_START_DATE.equals(block)) {
      details.put("startDate", CheckInDay.opensOn(event, at).toString());
    } else if (CheckInDay.AFTER_END_DATE.equals(block)) {
      details.put("endDate", event.endDate().toString());
    }
    throw new SceneException(ErrorCode.INVALID_STATE_TRANSITION, details);
  }

  private static RosterDeparture departureOf(
      RosterRow row,
      Map<UUID, Departure> departed,
      ArrivalRoster.Snapshot snapshot,
      Instant now,
      Instant since) {
    return DepartureStanding.of(
        CheckIn.CHECKED_IN.equals(row.status()),
        departed.get(row.participantId()),
        snapshot.leaveOf(row.participantId()),
        snapshot.zone(),
        now,
        since != null);
  }

  /**
   * {@code departed} and {@code due} over the people checked in now (#964, DEC-117 §4), today's for
   * a daily event (#1305).
   */
  private CheckInSummary.Departure departureCounts(
      UUID spaceId, UUID eventId, ArrivalRoster.Snapshot snapshot, Instant since) {
    Map<UUID, Departure> departed = departures.byParticipant(spaceId, eventId, since);
    Instant at = clock.instant();
    long gone = 0;
    long due = 0;
    for (UUID participantId : checkIns.checkedInIds(spaceId, eventId, null, since)) {
      RosterDeparture standing =
          DepartureStanding.of(
              true,
              departed.get(participantId),
              snapshot.leaveOf(participantId),
              snapshot.zone(),
              at,
              since != null);
      if (standing == null) {
        continue;
      }
      if (RosterDeparture.DEPARTED.equals(standing.status())) {
        gone++;
      } else if (RosterDeparture.DUE.equals(standing.status())) {
        due++;
      }
    }
    return new CheckInSummary.Departure(gone, due);
  }

  private static String departureFilter(String value) {
    if (value == null) {
      return null;
    }
    if (RosterDeparture.DEPARTED.equals(value)
        || RosterDeparture.DUE.equals(value)
        || RosterDeparture.LEAVING.equals(value)) {
      return value;
    }
    throw invalid("departure");
  }

  /** {@link CheckInDay#since} of the event: the start of today when it is daily (#1305). */
  Instant since(UUID spaceId, UUID eventId, Instant now) {
    return events.find(spaceId, eventId).map(event -> CheckInDay.since(event, now)).orElse(null);
  }

  /** Read time for the arrival standing, to the second like the meal counts. */
  Instant readTime() {
    return clock.instant().truncatedTo(ChronoUnit.SECONDS);
  }

  Instant now() {
    return clock.instant().truncatedTo(ChronoUnit.MICROS);
  }

  boolean mayRead(EventAccessGate.Opened opened, UUID actorId) {
    if (allows(opened, actorId, Permission.EVENT_READ)) {
      return true;
    }
    return opened.membership().seesEveryEvent();
  }

  boolean allows(EventAccessGate.Opened opened, UUID actorId, Permission permission) {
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

  static String requiredKey(String key) {
    if (key == null || key.isEmpty() || key.length() > KEY_MAX) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", KEY_FIELD));
    }
    return key;
  }

  static Request checkInRequest(JsonNode body) {
    JsonNode mode = field(body, "mode");
    if (mode == null || !mode.isString()) {
      throw invalid("mode");
    }
    if (QR.equals(mode.asString())) {
      JsonNode code = field(body, "code");
      if (code == null || !code.isString() || code.asString().isEmpty()) {
        throw invalid("code");
      }
      return new Request(QR, code.asString(), null);
    }
    if (MANUAL.equals(mode.asString())) {
      JsonNode participant = field(body, "participantId");
      if (participant == null || !participant.isString()) {
        throw invalid("participantId");
      }
      return new Request(MANUAL, null, requiredUuid(participant.asString(), "participantId"));
    }
    throw invalid("mode");
  }

  /**
   * A batch body: {@code {"mode":"QR","code":…}} (a family QR, or one person's) or {@code
   * {"mode":"MANUAL","participantIds":[…]}} with 1–{@link #BATCH_MAX} ids; repeats count once, in
   * the order first given.
   */
  static BatchRequest batchRequest(JsonNode body) {
    JsonNode mode = field(body, "mode");
    if (mode == null || !mode.isString()) {
      throw invalid("mode");
    }
    if (QR.equals(mode.asString())) {
      JsonNode code = field(body, "code");
      if (code == null || !code.isString() || code.asString().isEmpty()) {
        throw invalid("code");
      }
      return new BatchRequest(QR, code.asString(), List.of());
    }
    if (MANUAL.equals(mode.asString())) {
      JsonNode ids = field(body, "participantIds");
      if (ids == null || !ids.isArray() || ids.isEmpty() || ids.size() > BATCH_MAX) {
        throw invalid("participantIds");
      }
      LinkedHashSet<UUID> unique = new LinkedHashSet<>();
      for (JsonNode id : ids) {
        if (!id.isString()) {
          throw invalid("participantIds");
        }
        unique.add(requiredUuid(id.asString(), "participantIds"));
      }
      return new BatchRequest(MANUAL, null, List.copyOf(unique));
    }
    throw invalid("mode");
  }

  static String optionalReason(JsonNode body) {
    if (body == null || body.isNull() || body.isMissingNode()) {
      return null;
    }
    if (!body.isObject()) {
      throw invalid("reason");
    }
    JsonNode node = body.get("reason");
    if (node == null || node.isNull()) {
      return null;
    }
    if (!node.isString()) {
      throw invalid("reason");
    }
    String reason = node.asString().strip();
    if (reason.codePointCount(0, reason.length()) > REASON_MAX) {
      throw invalid("reason");
    }
    return reason.isEmpty() ? null : reason;
  }

  private static String searchText(String q) {
    if (q == null) {
      return null;
    }
    String text = q.strip();
    int length = text.codePointCount(0, text.length());
    if (length < 1 || length > Q_MAX) {
      throw invalid("q");
    }
    return text;
  }

  private static Boolean checkedInFilter(String value) {
    if (value == null) {
      return null;
    }
    if ("true".equals(value)) {
      return Boolean.TRUE;
    }
    if ("false".equals(value)) {
      return Boolean.FALSE;
    }
    throw invalid("checkedIn");
  }

  private static ArrivalStatus arrivalFilter(String value) {
    if (value == null) {
      return null;
    }
    if (!value.equals(value.toUpperCase(Locale.ROOT))) {
      throw invalid("arrival");
    }
    try {
      return ArrivalStatus.valueOf(value);
    } catch (IllegalArgumentException unknown) {
      throw invalid("arrival");
    }
  }

  private static UUID requiredUuid(String value, String fieldName) {
    if (value == null) {
      throw invalid(fieldName);
    }
    try {
      return UUID.fromString(value);
    } catch (IllegalArgumentException malformed) {
      throw invalid(fieldName);
    }
  }

  private static JsonNode field(JsonNode body, String name) {
    return body == null || !body.isObject() ? null : body.get(name);
  }

  private static SceneException invalid(String fieldName) {
    return new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", fieldName));
  }

  record Request(String method, String code, UUID participantId) {}

  record BatchRequest(String method, String code, List<UUID> participantIds) {}

  private record Arrival(String result, CheckIn checkIn) {}
}
