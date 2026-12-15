package app.scene.event.fee;

import app.scene.common.audit.AuditActions;
import app.scene.common.audit.AuditLogRepository;
import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.permission.Permission;
import app.scene.common.permission.PermissionEvaluator;
import app.scene.event.fee.mapper.FeeMapper;
import app.scene.event.feed.FeedArea;
import app.scene.event.feed.ParticipantFeedVersions;
import app.scene.event.lifecycle.EventAccessGate;
import app.scene.event.lifecycle.EventLocation;
import app.scene.event.lifecycle.EventRepository;
import app.scene.space.EventUserPermissionRepository;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;

/**
 * 회비 and 입금 확인 (DEC-132, api.md "회비"). Read needs effective {@code FINANCE_READ}, every write
 * effective {@code FINANCE_WRITE}: OWNER and MANAGER by default, STAFF only through a personal
 * GRANT. A space OWNER or ADMIN without the key gets {@code 403} too: who paid is money, not event
 * data. Writes need an event that is not ARCHIVED; an ENDED event still takes late payments. Order:
 * 404 → 403 → 400 → 409 state → 404 person → 409 version. The server never looks at the event type
 * (DEC-003) and does not check that the feature is on (DEC-120 §3: off only hides the menu).
 *
 * <p>Settings changes write {@code FEE_SETTINGS_UPDATED} and, when the amount appears or goes away,
 * raise {@code participant_feed_versions.home} so the participant home shows or hides its card. A
 * person change writes {@code FEE_CONFIRMED}, {@code FEE_UNCONFIRMED} or {@code
 * FEE_AMOUNT_CHANGED}; the memo is never audited. The participant sees a change through {@code
 * updates.fee}.
 */
@Service
public class FeeService {

  public static final int AMOUNT_MAX = 100_000_000;
  public static final int GUIDE_MAX = 300;
  public static final int MEMO_MAX = 100;

  private final EventAccessGate gate;
  private final EventRepository events;
  private final FeeMapper fees;
  private final EventUserPermissionRepository permissions;
  private final AuditLogRepository auditLogs;
  private final ParticipantFeedVersions feedVersions;
  private final Clock clock;

  public FeeService(
      EventAccessGate gate,
      EventRepository events,
      FeeMapper fees,
      EventUserPermissionRepository permissions,
      AuditLogRepository auditLogs,
      ParticipantFeedVersions feedVersions,
      Clock clock) {
    this.gate = gate;
    this.events = events;
    this.fees = fees;
    this.permissions = permissions;
    this.auditLogs = auditLogs;
    this.feedVersions = feedVersions;
    this.clock = clock;
  }

  @Transactional(readOnly = true)
  public FeeViews.Board board(UUID actorId, UUID eventId) {
    UUID spaceId = open(actorId, eventId, Permission.FINANCE_READ);
    FeeViews.Settings settings = FeeViews.Settings.of(fees.findSettings(spaceId, eventId));
    List<FeeViews.Person> people = new ArrayList<>();
    for (FeePersonRow row : fees.findPeople(spaceId, eventId, null)) {
      people.add(FeeViews.Person.of(row, settings.amount()));
    }
    return new FeeViews.Board(settings, people);
  }

  /**
   * Replaces all three values ({@code amount}, {@code guide}, {@code dueDate}); a key left out,
   * null or blank clears it. {@code expectedVersion} is the version read (0 before the first save).
   * The same values store nothing and return the settings.
   */
  @Transactional
  public FeeViews.Settings saveSettings(UUID actorId, UUID eventId, JsonNode body) {
    UUID spaceId = open(actorId, eventId, Permission.FINANCE_WRITE);
    JsonNode object = requireObject(body, "expectedVersion");
    Integer amount = amount(object.get("amount"), "amount");
    String guide = text(object.get("guide"), GUIDE_MAX, "guide");
    LocalDate dueDate = date(object.get("dueDate"));
    int expected = version(object.get("expectedVersion"));
    lockWritable(spaceId, eventId);

    FeeSettingsRow stored = fees.findSettings(spaceId, eventId);
    int current = stored == null ? 0 : stored.version();
    if (current != expected) {
      throw new SceneException(ErrorCode.CONCURRENT_MODIFICATION, Map.of("version", current));
    }
    List<String> changed = new ArrayList<>();
    if (!Objects.equals(stored == null ? null : stored.amount(), amount)) {
      changed.add("amount");
    }
    if (!Objects.equals(stored == null ? null : stored.guide(), guide)) {
      changed.add("guide");
    }
    if (!Objects.equals(stored == null ? null : stored.dueDate(), dueDate)) {
      changed.add("dueDate");
    }
    if (changed.isEmpty()) {
      return FeeViews.Settings.of(stored);
    }
    Instant now = now();
    int next = current + 1;
    fees.upsertSettings(spaceId, eventId, amount, guide, dueDate, next, actorId, now);
    boolean hadAmount = stored != null && stored.amount() != null;
    if (hadAmount != (amount != null)) {
      // features.fees follows whether an amount is set.
      feedVersions.bump(spaceId, eventId, FeedArea.HOME);
    }
    auditLogs.save(
        spaceId,
        eventId,
        actorId,
        AuditActions.FEE_SETTINGS_UPDATED,
        "{\"fields\":[\"" + String.join("\",\"", changed) + "\"],\"version\":" + next + "}",
        now);
    return new FeeViews.Settings(amount, guide, dueDate, next);
  }

  /**
   * Changes one person: {@code paid}, {@code customAmount} (null goes back to the event amount) and
   * {@code memo}. A key left out keeps its value. {@code expectedVersion} is the person's version
   * (0 before their first change). The same values store nothing.
   */
  @Transactional
  public FeeViews.Person savePerson(UUID actorId, UUID eventId, UUID participantId, JsonNode body) {
    UUID spaceId = open(actorId, eventId, Permission.FINANCE_WRITE);
    JsonNode object = requireObject(body, "expectedVersion");
    Boolean paid = null;
    if (object.has("paid")) {
      JsonNode node = object.get("paid");
      if (node == null || !node.isBoolean()) {
        throw invalid("paid");
      }
      paid = node.asBoolean();
    }
    Integer customAmount =
        object.has("customAmount") ? amount(object.get("customAmount"), "customAmount") : null;
    String memo = object.has("memo") ? text(object.get("memo"), MEMO_MAX, "memo") : null;
    int expected = version(object.get("expectedVersion"));
    lockWritable(spaceId, eventId);

    FeePersonRow row =
        fees.findPeople(spaceId, eventId, participantId).stream()
            .findFirst()
            .orElseThrow(() -> new SceneException(ErrorCode.RESOURCE_NOT_FOUND));
    int current = row.version() == null ? 0 : row.version();
    if (current != expected) {
      throw new SceneException(ErrorCode.CONCURRENT_MODIFICATION, Map.of("version", current));
    }
    boolean nextPaid = paid == null ? row.paid() : paid;
    Integer nextAmount = object.has("customAmount") ? customAmount : row.customAmount();
    String nextMemo = object.has("memo") ? memo : row.memo();
    FeeSettingsRow settings = fees.findSettings(spaceId, eventId);
    Integer eventAmount = settings == null ? null : settings.amount();
    boolean paidChanged = nextPaid != row.paid();
    boolean amountChanged = !Objects.equals(nextAmount, row.customAmount());
    if (!paidChanged && !amountChanged && Objects.equals(nextMemo, row.memo())) {
      return FeeViews.Person.of(row, eventAmount);
    }
    Instant now = now();
    int next = current + 1;
    Instant paidAt = nextPaid ? (paidChanged ? now : row.paidAt()) : null;
    fees.upsertPayment(
        spaceId,
        eventId,
        participantId,
        nextPaid,
        nextAmount,
        paidAt,
        nextPaid ? (paidChanged ? actorId : row.confirmedBy()) : null,
        nextMemo,
        next,
        actorId,
        now);
    String detail = "{\"participantId\":\"" + participantId + "\",\"version\":" + next + "}";
    if (paidChanged) {
      auditLogs.save(
          spaceId,
          eventId,
          actorId,
          nextPaid ? AuditActions.FEE_CONFIRMED : AuditActions.FEE_UNCONFIRMED,
          detail,
          now);
    }
    if (amountChanged) {
      auditLogs.save(spaceId, eventId, actorId, AuditActions.FEE_AMOUNT_CHANGED, detail, now);
    }
    return FeeViews.Person.of(fees.findPeople(spaceId, eventId, participantId).get(0), eventAmount);
  }

  private UUID open(UUID actorId, UUID eventId, Permission permission) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!allows(opened, actorId, permission)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    return opened.location().spaceId();
  }

  private void lockWritable(UUID spaceId, UUID eventId) {
    if ("ARCHIVED".equals(events.getForUpdate(spaceId, eventId).lifecycleStatus())) {
      throw new SceneException(ErrorCode.EVENT_ARCHIVED);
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

  private static JsonNode requireObject(JsonNode body, String field) {
    if (body == null || !body.isObject()) {
      throw invalid(field);
    }
    return body;
  }

  /** Whole won from 0 to {@link #AMOUNT_MAX}; missing or null is null. */
  private static Integer amount(JsonNode node, String field) {
    if (node == null || node.isNull()) {
      return null;
    }
    if (!node.isIntegralNumber()
        || !node.canConvertToInt()
        || node.asInt() < 0
        || node.asInt() > AMOUNT_MAX) {
      throw invalid(field);
    }
    return node.asInt();
  }

  /** Plain text up to {@code max} characters; missing, null or blank is null. */
  private static String text(JsonNode node, int max, String field) {
    if (node == null || node.isNull()) {
      return null;
    }
    if (!node.isString()) {
      throw invalid(field);
    }
    String value = node.asString().strip();
    if (value.codePointCount(0, value.length()) > max) {
      throw invalid(field);
    }
    return value.isEmpty() ? null : value;
  }

  private static LocalDate date(JsonNode node) {
    if (node == null || node.isNull()) {
      return null;
    }
    if (!node.isString() || !node.asString().matches("\\d{4}-\\d{2}-\\d{2}")) {
      throw invalid("dueDate");
    }
    try {
      return LocalDate.parse(node.asString());
    } catch (DateTimeParseException e) {
      throw invalid("dueDate");
    }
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
