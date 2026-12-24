package app.scene.event.application;

import app.scene.common.audit.AuditActions;
import app.scene.common.audit.AuditLogRepository;
import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.permission.Permission;
import app.scene.common.permission.PermissionEvaluator;
import app.scene.common.sheet.ProtectedSheet;
import app.scene.event.application.mapper.ApplicationTableMapper;
import app.scene.event.application.param.EventApplicationKey;
import app.scene.event.feature.EventFeature;
import app.scene.event.feature.EventFeatureRepository;
import app.scene.event.fee.FeePersonRow;
import app.scene.event.fee.mapper.FeeMapper;
import app.scene.event.form.FormFieldRow;
import app.scene.event.form.FormRepository;
import app.scene.event.form.FormRow;
import app.scene.event.form.MealSlots;
import app.scene.event.lifecycle.EventAccessGate;
import app.scene.event.lifecycle.EventLocation;
import app.scene.event.lifecycle.EventProfile;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.ride.PublishedRides;
import app.scene.event.room.Lodging;
import app.scene.event.room.RoomDesk;
import app.scene.identity.access.PersonalDataLog;
import app.scene.space.EventUserPermissionRepository;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Applicant list as one CSV file (#233). Only effective {@code DATA_EXPORT} on the event downloads
 * (DEC-054): the event OWNER and MANAGER by default, or an operator with a personal GRANT. Phone
 * questions are in the file only with effective {@code PARTICIPANT_CONTACT_READ} (#1019). {@code
 * EVENT_READ} alone, and a space OWNER or ADMIN without that key, get {@code 403 FORBIDDEN}. Every
 * lifecycle state downloads, ARCHIVED included (DEC-061).
 *
 * <p>The file is built and sent in the same request, so the permission is checked at each download.
 * The separate create job, purpose choice, re-authentication and expiring link of #12 are not
 * built. Each download writes one {@code APPLICATIONS_EXPORTED} audit row whose detail is the row
 * count only. No answer, name or phone goes to the audit row (DEC-055).
 */
@Service
public class ApplicationExportService {

  /**
   * Same zone as the operator list's submit time. A submit time is a record of when someone acted,
   * not an event time, so it stays Korea time whatever the event zone is (DEC-131).
   */
  static final ZoneId RECORD_ZONE = ZoneId.of("Asia/Seoul");

  static final String SUBMITTED_AT = "제출 시각";

  /** Last column in RANGE mode: the attended slots (DEC-074). */
  static final String SLOTS = "참석 일정";

  /**
   * Last column (G5 #460, DEC-085 §10): the room of the latest room publication, or {@link
   * #NOT_LODGING} for someone without a published room who sleeps no night, else blank (before the
   * first publication too).
   */
  static final String ROOM = "방";

  static final String RIDE = "차량";

  static final String NOT_LODGING = "숙박 안 함";

  /**
   * Last column (DEC-132): {@link #FEE_PAID} for a confirmed payment, else blank. Only while the 회비
   * feature is on and the downloader holds {@code FINANCE_READ}.
   */
  static final String FEE = "회비 확인";

  static final String FEE_PAID = "확인";

  private static final DateTimeFormatter SUBMITTED_FORMAT =
      DateTimeFormatter.ofPattern("yyyy. M. d. HH:mm").withZone(RECORD_ZONE);
  private static final DateTimeFormatter FILE_DATE =
      DateTimeFormatter.ofPattern("yyyyMMdd-HHmm").withZone(RECORD_ZONE);
  private static final int FILE_NAME_MAX = 60;

  private final EventAccessGate gate;
  private final EventRepository events;
  private final FormRepository forms;
  private final ApplicationRepository applications;
  private final ApplicationTableMapper tables;
  private final RoomDesk roomDesk;
  private final PublishedRides publishedRides;
  private final EventUserPermissionRepository permissions;
  private final EventFeatureRepository features;
  private final FeeMapper fees;
  private final AuditLogRepository auditLogs;
  private final PersonalDataLog downloads;
  private final JsonMapper json;
  private final Clock clock;

  public ApplicationExportService(
      EventAccessGate gate,
      EventRepository events,
      FormRepository forms,
      ApplicationRepository applications,
      ApplicationTableMapper tables,
      RoomDesk roomDesk,
      PublishedRides publishedRides,
      EventUserPermissionRepository permissions,
      EventFeatureRepository features,
      FeeMapper fees,
      AuditLogRepository auditLogs,
      PersonalDataLog downloads,
      JsonMapper json,
      Clock clock) {
    this.gate = gate;
    this.events = events;
    this.forms = forms;
    this.applications = applications;
    this.tables = tables;
    this.roomDesk = roomDesk;
    this.publishedRides = publishedRides;
    this.permissions = permissions;
    this.features = features;
    this.fees = fees;
    this.auditLogs = auditLogs;
    this.downloads = downloads;
    this.json = json;
    this.clock = clock;
  }

  /** One downloaded file. {@code count} is the number of applicant rows. */
  public record ExportFile(String fileName, byte[] body, int count) {}

  /**
   * The applicant list as a password-protected .xlsx (#1406, 제7조 ⑤·제12조): the operator says what it
   * is for, and the purpose and the people in it go to the 개인정보 처리 기록.
   */
  @Transactional
  public ExportFile export(UUID actorId, UUID eventId, String purpose, String password) {
    ProtectedSheet.check(purpose, password);
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!allows(opened, actorId, Permission.DATA_EXPORT)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    UUID spaceId = opened.location().spaceId();
    FormRow form = forms.findByEvent(spaceId, eventId).orElse(null);
    List<FormFieldRow> allFields =
        form == null ? List.of() : forms.findFields(spaceId, eventId, form.id());
    AttendedSlots attended =
        AttendedSlots.of(
            form == null ? null : form.setup(),
            allFields,
            events.findWords(spaceId, eventId).meeting().word,
            json);
    // #1019: without effective PARTICIPANT_CONTACT_READ the phone questions are left out, as in the
    // applicant table.
    boolean contactVisible = allows(opened, actorId, Permission.PARTICIPANT_CONTACT_READ);
    List<FormFieldRow> fields = new ArrayList<>();
    List<JsonNode> configs = new ArrayList<>();
    for (FormFieldRow field : allFields) {
      JsonNode config = field.config() == null ? null : json.readTree(field.config());
      if (!contactVisible && ApplicationTableService.isPhone(field, config)) {
        continue;
      }
      fields.add(field);
      configs.add(config);
    }
    // DEC-074: in RANGE mode the attended slots are not one answer, so they get their own column.
    boolean slotColumn = attended.range() && !attended.days().isEmpty();
    Map<String, String> slotLabels = new HashMap<>();
    for (MealSlots.Day day : attended.days()) {
      for (MealSlots.Slot slot : day.slots()) {
        slotLabels.put(slot.optionId(), day.label() + " " + slot.label());
      }
    }
    List<ApplicationRow> rows = applications.listSubmitted(spaceId, eventId);
    Map<UUID, Map<UUID, String>> answers = new HashMap<>();
    for (ExportAnswerRow answer : applications.listSubmittedAnswers(spaceId, eventId)) {
      answers
          .computeIfAbsent(answer.applicationId(), id -> new HashMap<>())
          .put(answer.fieldId(), answer.value());
    }

    List<String> header = new ArrayList<>();
    header.add(SUBMITTED_AT);
    for (FormFieldRow field : fields) {
      header.add(AnswerText.label(field.label(), field.hidden()));
    }
    if (slotColumn) {
      header.add(SLOTS);
    }
    header.add(ROOM);
    RoomDesk.Stays stays = roomDesk.all(spaceId, eventId);
    PublishedRides.Placements riders = publishedRides.placements(spaceId, eventId);
    // DEC-118 §15: an event that never published vehicles has no 차량 column at all.
    boolean rideColumn = riders.publishedAt() != null;
    if (rideColumn) {
      header.add(RIDE);
    }
    boolean feeColumn =
        features.find(spaceId, eventId).contains(EventFeature.FEES)
            && allows(opened, actorId, Permission.FINANCE_READ);
    Set<UUID> paid = new HashSet<>();
    if (feeColumn) {
      header.add(FEE);
      for (FeePersonRow person : fees.findPeople(spaceId, eventId, null)) {
        if (person.paid()) {
          paid.add(person.participantId());
        }
      }
    }
    Map<UUID, UUID> participants = new HashMap<>();
    for (ApplicationTableState state :
        tables.findStates(EventApplicationKey.of(spaceId, eventId))) {
      participants.put(state.applicationId(), state.participantId());
    }
    List<List<String>> table = new ArrayList<>();
    table.add(header);
    for (ApplicationRow row : rows) {
      Map<UUID, String> stored = answers.getOrDefault(row.applicationId(), Map.of());
      List<String> line = new ArrayList<>();
      line.add(row.submittedAt() == null ? "" : SUBMITTED_FORMAT.format(row.submittedAt()));
      for (int i = 0; i < fields.size(); i++) {
        FormFieldRow field = fields.get(i);
        String value = stored.get(field.fieldId());
        line.add(
            value == null
                ? ""
                : AnswerText.format(field.answerType(), configs.get(i), json.readTree(value)));
      }
      if (slotColumn) {
        Map<UUID, JsonNode> trees = new HashMap<>();
        stored.forEach((fieldId, value) -> trees.put(fieldId, json.readTree(value)));
        List<String> ids = attended.of(trees);
        line.add(ids == null ? "" : String.join(", ", ids.stream().map(slotLabels::get).toList()));
      }
      line.add(roomCell(stays.of(participants.get(row.applicationId()))));
      if (rideColumn) {
        PublishedRides.PublishedRide ride = riders.of(participants.get(row.applicationId()));
        line.add(ride == null ? "" : ride.name());
      }
      if (feeColumn) {
        line.add(paid.contains(participants.get(row.applicationId())) ? FEE_PAID : "");
      }
      table.add(line);
    }

    Instant now = clock.instant();
    auditLogs.save(
        spaceId,
        eventId,
        actorId,
        AuditActions.APPLICATIONS_EXPORTED,
        "{\"count\":" + rows.size() + ",\"protected\":true}",
        now);
    downloads.downloaded(
        actorId,
        spaceId,
        eventId,
        ROUTE_EXPORT,
        rows.stream().map(ApplicationRow::applicationId).toList(),
        purpose.strip());
    String eventName = events.findProfile(eventId).map(EventProfile::name).orElse("");
    return new ExportFile(
        fileName(eventName, now),
        ProtectedSheet.write(SHEET, table, List.of(), password),
        rows.size());
  }

  /**
   * The 참가 현황 table as the operator sees it (#846), as a password-protected .xlsx (#1406). The
   * cells come from the screen; the server checks DATA_EXPORT, records who downloaded which
   * applications and why, and encrypts.
   */
  @Transactional
  public ExportFile sheet(UUID actorId, UUID eventId, SheetRequest request) {
    if (request == null || request.header() == null || request.rows() == null) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED);
    }
    ProtectedSheet.check(request.purpose(), request.password());
    if (request.rows().size() > SHEET_ROWS_MAX || request.header().size() > SHEET_COLUMNS_MAX) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED);
    }
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!allows(opened, actorId, Permission.DATA_EXPORT)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    UUID spaceId = opened.location().spaceId();
    List<List<String>> table = new ArrayList<>();
    table.add(request.header());
    table.addAll(request.rows());
    List<UUID> subjects = request.applicationIds() == null ? List.of() : request.applicationIds();
    Instant now = clock.instant();
    auditLogs.save(
        spaceId,
        eventId,
        actorId,
        AuditActions.APPLICATIONS_EXPORTED,
        "{\"count\":" + request.rows().size() + ",\"protected\":true,\"screen\":true}",
        now);
    downloads.downloaded(
        actorId, spaceId, eventId, ROUTE_SHEET, subjects, request.purpose().strip());
    String eventName = events.findProfile(eventId).map(EventProfile::name).orElse("");
    return new ExportFile(
        sheetFileName(eventName, now),
        ProtectedSheet.write(
            SHEET,
            table,
            request.widths() == null ? List.of() : request.widths(),
            request.password()),
        request.rows().size());
  }

  /** What the 참가 현황 screen sends for its download. */
  public record SheetRequest(
      String purpose,
      String password,
      List<String> header,
      List<List<String>> rows,
      List<Integer> widths,
      List<UUID> applicationIds) {}

  static final String SHEET = "참가현황";
  static final int SHEET_ROWS_MAX = 20_000;
  static final int SHEET_COLUMNS_MAX = 500;
  static final String ROUTE_EXPORT = "POST /api/v1/operator/events/{eventId}/applications/export";
  static final String ROUTE_SHEET = "POST /api/v1/operator/events/{eventId}/applications/sheet";

  /** {@code 행사이름_참가현황_20261117-1430.xlsx}, as the screen named it before (#846). */
  static String sheetFileName(String eventName, Instant now) {
    return fileName(eventName, now).replace("_신청자_", "_참가현황_").replace("신청자_", "참가현황_");
  }

  static String roomCell(RoomDesk.Stay stay) {
    if (stay.room() != null) {
      return stay.room().name();
    }
    return stay.lodging() == Lodging.NOT_LODGING ? NOT_LODGING : "";
  }

  /** {@code 행사이름_신청자_20261117-1430.csv}. Path and control characters are dropped. */
  static String fileName(String eventName, Instant now) {
    String cleaned =
        eventName == null
            ? ""
            : eventName.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "").replaceAll("\\s+", " ").trim();
    if (cleaned.length() > FILE_NAME_MAX) {
      cleaned = cleaned.substring(0, FILE_NAME_MAX).trim();
    }
    String stamp = FILE_DATE.format(now);
    return cleaned.isEmpty() ? "신청자_" + stamp + ".xlsx" : cleaned + "_신청자_" + stamp + ".xlsx";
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
}
