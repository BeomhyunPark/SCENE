package app.scene.event.expense;

import app.scene.common.audit.AuditActions;
import app.scene.common.audit.AuditLogRepository;
import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.permission.Permission;
import app.scene.common.permission.PermissionEvaluator;
import app.scene.event.expense.mapper.ExpenseMapper;
import app.scene.event.lifecycle.EventAccessGate;
import app.scene.event.lifecycle.EventLocation;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.lifecycle.EventRow;
import app.scene.event.notice.polish.AiDailyCalls;
import app.scene.event.notice.polish.AiProperties;
import app.scene.event.notice.polish.ContactMask;
import app.scene.event.schedule.paste.SchedulePaste;
import app.scene.space.EventUserPermissionRepository;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * 지출 (DEC-159, api.md "지출"): receipts the person who keeps the money photographs as they come, the
 * budget and other incomes, and what the 정산표 sums. Read needs effective {@code FINANCE_READ}, every
 * write {@code FINANCE_WRITE}, the same keys as 회비 (DEC-132): OWNER and MANAGER by default, STAFF
 * only through a personal GRANT. Writes need an event that is not ARCHIVED. The server does not
 * check that the feature is on (DEC-120 §3: off only hides the menu).
 *
 * <p>A new receipt is stored first, with its photo, and then read by the model when the server has
 * a key: the model fills the date, shop, amount and category while no operator has saved the row. A
 * model that is off, at its daily limit or out of credits, or that fails, leaves the row to fill by
 * hand ({@code needsCheck}). The upload never fails for the model. The phone makes {@code clientId}
 * when the photo is taken, so a retry after a dropped connection returns the same row. Logs carry
 * the event, the outcome, the photo bytes, tokens and time, never the photo or what it says.
 */
@Service
public class ExpenseService {

  public static final String FEATURE = "RECEIPT_READ";
  public static final int AMOUNT_MAX = 1_000_000_000;
  public static final int STORE_MAX = 60;
  public static final int CATEGORY_MAX = 20;
  public static final int PAYER_MAX = 30;
  public static final int MEMO_MAX = 100;
  public static final int INCOME_LABEL_MAX = 30;
  public static final int INCOMES_MAX = 10;
  public static final int ITEMS_MAX = 2000;
  public static final int IMAGE_BYTES_MAX = SchedulePaste.IMAGE_BYTES_MAX;

  /** The categories offered and given to the model; an operator may type another. */
  public static final List<String> CATEGORIES = List.of("식비", "간식", "교통", "숙소", "물품", "인쇄", "기타");

  private static final Logger log = LoggerFactory.getLogger(ExpenseService.class);

  record Photo(String mediaType, byte[] data) {}

  record NewExpense(
      UUID clientId,
      LocalDate spentOn,
      String store,
      Integer amount,
      String category,
      String payer,
      String memo,
      boolean needsCheck,
      Photo photo) {}

  private final EventAccessGate gate;
  private final EventRepository events;
  private final ExpenseMapper expenses;
  private final ExpenseStore store;
  private final EventUserPermissionRepository permissions;
  private final AuditLogRepository auditLogs;
  private final AiProperties ai;
  private final AiDailyCalls daily;
  private final ReceiptModel model;
  private final JsonMapper json;
  private final Clock clock;

  public ExpenseService(
      EventAccessGate gate,
      EventRepository events,
      ExpenseMapper expenses,
      ExpenseStore store,
      EventUserPermissionRepository permissions,
      AuditLogRepository auditLogs,
      AiProperties ai,
      AiDailyCalls daily,
      ReceiptModel model,
      JsonMapper json,
      Clock clock) {
    this.gate = gate;
    this.events = events;
    this.expenses = expenses;
    this.store = store;
    this.permissions = permissions;
    this.auditLogs = auditLogs;
    this.ai = ai;
    this.daily = daily;
    this.model = model;
    this.json = json;
    this.clock = clock;
  }

  @Transactional(readOnly = true)
  public ExpenseViews.Board board(UUID actorId, UUID eventId) {
    UUID spaceId = open(actorId, eventId, Permission.FINANCE_READ);
    FeeIncome fee = expenses.feeIncome(spaceId, eventId);
    return new ExpenseViews.Board(
        settings(expenses.findSettings(spaceId, eventId)),
        expenses.findAll(spaceId, eventId).stream().map(ExpenseViews.Item::of).toList(),
        new ExpenseViews.Fee(fee == null ? 0 : fee.paidCount(), fee == null ? 0 : fee.received()),
        CATEGORIES,
        ai.enabled());
  }

  /**
   * {@code clientId} (required), and either {@code image: {mediaType, data}} or what was paid typed
   * in ({@code spentOn}, {@code store}, {@code amount}, {@code category}, {@code payer}, {@code
   * memo}). 404 → 403 → 400 → 409 state → the row (200), read by the model when it came with a
   * photo.
   */
  public ExpenseViews.Item add(UUID actorId, UUID eventId, JsonNode body) {
    UUID spaceId = open(actorId, eventId, Permission.FINANCE_WRITE);
    JsonNode object = requireObject(body, "clientId");
    UUID clientId = uuid(object.get("clientId"));
    Photo photo = photo(object.get("image"));
    String category = text(object.get("category"), CATEGORY_MAX, "category");
    Integer amount = amount(object.get("amount"), "amount");
    LocalDate spentOn = date(object.get("spentOn"), "spentOn");
    String shop = text(object.get("store"), STORE_MAX, "store");
    NewExpense expense =
        new NewExpense(
            clientId,
            photo == null ? spentOn : null,
            photo == null ? shop : null,
            photo == null ? amount : null,
            photo == null ? category : null,
            text(object.get("payer"), PAYER_MAX, "payer"),
            text(object.get("memo"), MEMO_MAX, "memo"),
            photo != null || amount == null,
            photo);
    ExpenseRow row = store.insert(spaceId, eventId, actorId, expense, now());
    if (photo == null || row.version() != 1 || !row.needsCheck() || row.amount() != null) {
      return ExpenseViews.Item.of(row);
    }
    read(spaceId, eventId, actorId, row, photo);
    return ExpenseViews.Item.of(expenses.find(spaceId, eventId, row.id()));
  }

  /** The model reads the photo once; any refusal leaves the row as it is, to fill by hand. */
  private void read(UUID spaceId, UUID eventId, UUID actorId, ExpenseRow row, Photo photo) {
    if (!ai.enabled()) {
      return;
    }
    try {
      daily.take(FEATURE, spaceId, eventId);
    } catch (SceneException e) {
      log.info("receipt read skipped event={} reason={}", eventId, e.code());
      return;
    }
    EventRow event = events.find(spaceId, eventId).orElse(null);
    LocalDate today =
        LocalDate.now(clock.withZone(event == null ? Clock.systemUTC().getZone() : event.zone()));
    List<String> days = new ArrayList<>();
    if (event != null && event.startDate() != null) {
      days.add(event.startDate().toString());
      if (event.endDate() != null && !event.endDate().equals(event.startDate())) {
        days.add(event.endDate().toString());
      }
    }
    long started = System.nanoTime();
    try {
      ReceiptModel.Reply reply =
          model.read(
              new ReceiptModel.Request(
                  photo.mediaType(),
                  Base64.getEncoder().encodeToString(photo.data()),
                  days,
                  CATEGORIES));
      daily.used(FEATURE, spaceId, eventId, actorId, reply.inputTokens(), reply.outputTokens());
      LocalDate date = readDate(reply.date());
      String shop = readStore(reply.store());
      Integer total = readTotal(reply.total());
      String category = CATEGORIES.contains(reply.category()) ? reply.category() : "기타";
      boolean check = !reply.sure() || date == null || shop == null || total == null;
      expenses.fillRead(
          spaceId, eventId, row.id(), date == null ? today : date, shop, total, category, check);
      log.info(
          "receipt read ok event={} model={} imageBytes={} sure={} inputTokens={} outputTokens={}"
              + " ms={}",
          eventId,
          ai.model(FEATURE),
          photo.data().length,
          !check,
          reply.inputTokens(),
          reply.outputTokens(),
          millis(started));
    } catch (ReceiptModel.Failure e) {
      expenses.fillRead(spaceId, eventId, row.id(), today, null, null, null, true);
      log.warn(
          "receipt read failed event={} model={} imageBytes={} reason={} ms={}",
          eventId,
          ai.model(FEATURE),
          photo.data().length,
          e.getMessage(),
          millis(started));
    }
  }

  /**
   * Changes the keys given among {@code spentOn}, {@code store}, {@code amount}, {@code category},
   * {@code payer}, {@code repaid}, {@code memo}; a key left out keeps its value. Clears {@code
   * needsCheck}. {@code expectedVersion} is the version read.
   */
  @Transactional
  public ExpenseViews.Item update(UUID actorId, UUID eventId, UUID id, JsonNode body) {
    UUID spaceId = open(actorId, eventId, Permission.FINANCE_WRITE);
    JsonNode o = requireObject(body, "expectedVersion");
    int expected = version(o.get("expectedVersion"));
    LocalDate spentOn = o.has("spentOn") ? date(o.get("spentOn"), "spentOn") : null;
    String shop = o.has("store") ? text(o.get("store"), STORE_MAX, "store") : null;
    Integer amount = o.has("amount") ? amount(o.get("amount"), "amount") : null;
    String category = o.has("category") ? text(o.get("category"), CATEGORY_MAX, "category") : null;
    String payer = o.has("payer") ? text(o.get("payer"), PAYER_MAX, "payer") : null;
    String memo = o.has("memo") ? text(o.get("memo"), MEMO_MAX, "memo") : null;
    Boolean repaid = null;
    if (o.has("repaid")) {
      if (!o.get("repaid").isBoolean()) {
        throw invalid("repaid");
      }
      repaid = o.get("repaid").asBoolean();
    }
    store.lockWritable(spaceId, eventId);
    ExpenseRow row = found(spaceId, eventId, id);
    if (row.version() != expected) {
      throw new SceneException(ErrorCode.CONCURRENT_MODIFICATION, Map.of("version", row.version()));
    }
    String nextPayer = o.has("payer") ? payer : row.payer();
    ExpenseRow next =
        row.with(
            o.has("spentOn") ? spentOn : row.spentOn(),
            o.has("store") ? shop : row.store(),
            o.has("amount") ? amount : row.amount(),
            o.has("category") ? category : row.category(),
            nextPayer,
            nextPayer != null && (repaid == null ? row.repaid() : repaid),
            o.has("memo") ? memo : row.memo());
    if (next.equals(row) && !row.needsCheck()) {
      return ExpenseViews.Item.of(row);
    }
    Instant now = now();
    expenses.update(
        spaceId,
        eventId,
        id,
        next.spentOn(),
        next.store(),
        next.amount(),
        next.category(),
        next.payer(),
        next.repaid(),
        next.memo(),
        row.version() + 1,
        actorId,
        now);
    auditLogs.save(
        spaceId,
        eventId,
        actorId,
        AuditActions.EXPENSE_UPDATED,
        "{\"expenseId\":\"" + id + "\",\"version\":" + (row.version() + 1) + "}",
        now);
    return ExpenseViews.Item.of(expenses.find(spaceId, eventId, id));
  }

  /** Deletes the row and its photo. 404 when it is gone already. */
  @Transactional
  public void delete(UUID actorId, UUID eventId, UUID id) {
    UUID spaceId = open(actorId, eventId, Permission.FINANCE_WRITE);
    store.lockWritable(spaceId, eventId);
    found(spaceId, eventId, id);
    expenses.deletePhoto(spaceId, eventId, id);
    expenses.delete(spaceId, eventId, id);
    auditLogs.save(
        spaceId,
        eventId,
        actorId,
        AuditActions.EXPENSE_DELETED,
        "{\"expenseId\":\"" + id + "\"}",
        now());
  }

  @Transactional(readOnly = true)
  public ExpensePhoto photo(UUID actorId, UUID eventId, UUID id) {
    UUID spaceId = open(actorId, eventId, Permission.FINANCE_READ);
    ExpensePhoto photo = expenses.findPhoto(spaceId, eventId, id);
    if (photo == null) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    return photo;
  }

  /** Replaces {@code budget} and {@code incomes} ({@code [{label, amount}]}). */
  @Transactional
  public ExpenseViews.Settings saveSettings(UUID actorId, UUID eventId, JsonNode body) {
    UUID spaceId = open(actorId, eventId, Permission.FINANCE_WRITE);
    JsonNode o = requireObject(body, "expectedVersion");
    int expected = version(o.get("expectedVersion"));
    Integer budget = amount(o.get("budget"), "budget");
    List<ExpenseViews.Income> incomes = incomes(o.get("incomes"));
    store.lockWritable(spaceId, eventId);
    ExpenseSettingsRow stored = expenses.findSettings(spaceId, eventId);
    ExpenseViews.Settings current = settings(stored);
    if (current.version() != expected) {
      throw new SceneException(
          ErrorCode.CONCURRENT_MODIFICATION, Map.of("version", current.version()));
    }
    if (Objects.equals(current.budget(), budget) && current.incomes().equals(incomes)) {
      return current;
    }
    int next = current.version() + 1;
    Instant now = now();
    expenses.upsertSettings(
        spaceId, eventId, budget, json.writeValueAsString(incomes), next, actorId, now);
    auditLogs.save(
        spaceId,
        eventId,
        actorId,
        AuditActions.EXPENSE_SETTINGS_UPDATED,
        "{\"version\":" + next + "}",
        now);
    return new ExpenseViews.Settings(budget, incomes, next);
  }

  /** The rows, settings and 회비 income for the files ({@link ExpenseFiles}). */
  @Transactional(readOnly = true)
  public ExpenseFiles.Data data(UUID actorId, UUID eventId) {
    UUID spaceId = open(actorId, eventId, Permission.FINANCE_READ);
    return new ExpenseFiles.Data(
        settings(expenses.findSettings(spaceId, eventId)),
        expenses.findAll(spaceId, eventId),
        expenses.feeIncome(spaceId, eventId),
        id -> expenses.findPhoto(spaceId, eventId, id));
  }

  private ExpenseViews.Settings settings(ExpenseSettingsRow row) {
    if (row == null) {
      return new ExpenseViews.Settings(null, List.of(), 0);
    }
    List<ExpenseViews.Income> incomes = new ArrayList<>();
    try {
      for (JsonNode item : json.readTree(row.incomes())) {
        incomes.add(
            new ExpenseViews.Income(item.get("label").asString(), item.get("amount").asInt()));
      }
    } catch (JacksonException | NullPointerException e) {
      log.warn("expense incomes unreadable");
    }
    return new ExpenseViews.Settings(row.budget(), List.copyOf(incomes), row.version());
  }

  private ExpenseRow found(UUID spaceId, UUID eventId, UUID id) {
    ExpenseRow row = expenses.find(spaceId, eventId, id);
    if (row == null) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    return row;
  }

  private UUID open(UUID actorId, UUID eventId, Permission permission) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (opened.eventRole() == null) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    EventLocation location = opened.location();
    String effect =
        permissions
            .findEffect(location.spaceId(), location.id(), actorId, permission.name())
            .orElse(null);
    if (!PermissionEvaluator.allows(
        permission, opened.eventRole(), opened.authorityEnded(), effect)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    return location.spaceId();
  }

  private Instant now() {
    return clock.instant().truncatedTo(ChronoUnit.MICROS);
  }

  // ---- what the model wrote ----

  static LocalDate readDate(String text) {
    if (text == null || !text.strip().matches("\\d{4}-\\d{2}-\\d{2}")) {
      return null;
    }
    try {
      return LocalDate.parse(text.strip());
    } catch (DateTimeParseException e) {
      return null;
    }
  }

  static String readStore(String text) {
    if (text == null) {
      return null;
    }
    String value = ContactMask.strip(text).strip().replaceAll("\\s+", " ");
    if (value.isEmpty()) {
      return null;
    }
    return value.codePointCount(0, value.length()) > STORE_MAX
        ? value.substring(0, value.offsetByCodePoints(0, STORE_MAX))
        : value;
  }

  static Integer readTotal(String text) {
    if (text == null) {
      return null;
    }
    String digits = text.replaceAll("[,\\s원₩]", "");
    if (!digits.matches("\\d{1,10}")) {
      return null;
    }
    long value = Long.parseLong(digits);
    return value > 0 && value <= AMOUNT_MAX ? (int) value : null;
  }

  // ---- request bodies ----

  private static Photo photo(JsonNode node) {
    if (node == null || node.isNull()) {
      return null;
    }
    JsonNode type = node.get("mediaType");
    JsonNode data = node.get("data");
    if (!node.isObject() || type == null || !type.isString() || data == null || !data.isString()) {
      throw invalid("image");
    }
    String base64 = data.asString();
    if (!List.of("image/jpeg", "image/png", "image/webp").contains(type.asString())
        || base64.isEmpty()
        || base64.length() > (IMAGE_BYTES_MAX / 3 + 1) * 4) {
      throw invalid("image");
    }
    byte[] bytes;
    try {
      bytes = Base64.getDecoder().decode(base64);
    } catch (IllegalArgumentException e) {
      throw invalid("image");
    }
    if (bytes.length > IMAGE_BYTES_MAX || !SchedulePaste.looksLike(type.asString(), bytes)) {
      throw invalid("image");
    }
    return new Photo(type.asString(), bytes);
  }

  private static List<ExpenseViews.Income> incomes(JsonNode node) {
    if (node == null || node.isNull()) {
      return List.of();
    }
    if (!node.isArray() || node.size() > INCOMES_MAX) {
      throw invalid("incomes");
    }
    List<ExpenseViews.Income> list = new ArrayList<>();
    for (JsonNode item : node) {
      if (!item.isObject()) {
        throw invalid("incomes");
      }
      String label = text(item.get("label"), INCOME_LABEL_MAX, "incomes");
      Integer amount = amount(item.get("amount"), "incomes");
      if (label == null || amount == null) {
        throw invalid("incomes");
      }
      list.add(new ExpenseViews.Income(label, amount));
    }
    return List.copyOf(list);
  }

  private static JsonNode requireObject(JsonNode body, String field) {
    if (body == null || !body.isObject()) {
      throw invalid(field);
    }
    return body;
  }

  private static UUID uuid(JsonNode node) {
    if (node == null || !node.isString()) {
      throw invalid("clientId");
    }
    try {
      return UUID.fromString(node.asString());
    } catch (IllegalArgumentException e) {
      throw invalid("clientId");
    }
  }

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

  private static LocalDate date(JsonNode node, String field) {
    if (node == null || node.isNull()) {
      return null;
    }
    if (!node.isString() || !node.asString().matches("\\d{4}-\\d{2}-\\d{2}")) {
      throw invalid(field);
    }
    try {
      return LocalDate.parse(node.asString());
    } catch (DateTimeParseException e) {
      throw invalid(field);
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

  private static long millis(long started) {
    return (System.nanoTime() - started) / 1_000_000;
  }
}
