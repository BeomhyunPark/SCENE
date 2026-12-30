package app.scene.event.application;

import app.scene.common.audit.AuditActions;
import app.scene.common.audit.AuditLogRepository;
import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.permission.Permission;
import app.scene.common.permission.PermissionEvaluator;
import app.scene.event.application.mapper.ApplicationTableMapper;
import app.scene.event.application.param.EventApplicationKey;
import app.scene.event.capacity.CapacityService;
import app.scene.event.checkin.CheckInToday;
import app.scene.event.form.FormFieldRow;
import app.scene.event.form.FormRepository;
import app.scene.event.form.FormRow;
import app.scene.event.form.MealSlots;
import app.scene.event.lifecycle.EventAccessGate;
import app.scene.event.lifecycle.EventLocation;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.ride.PublishedRides;
import app.scene.event.room.RoomDesk;
import app.scene.space.EventUserPermissionRepository;
import java.time.Clock;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Applicant table, the 참가 현황 screen (#308). Who reads it is the same as the list and the detail:
 * effective {@code PARTICIPANT_READ}, or an active space OWNER or ADMIN (#1033). Default STAFF does
 * not; it works the desk with the check-in roster. It writes no file, so it is not an export and
 * does not need {@code DATA_EXPORT}; the CSV still does (DEC-054).
 *
 * <ul>
 *   <li>Phone questions (SYSTEM {@code PHONE}, or a text question with {@code format: PHONE}) are
 *       columns only for effective {@code PARTICIPANT_CONTACT_READ}. Without it the columns and
 *       their answers are not sent. When they are sent, one {@code APPLICANT_CONTACTS_VIEWED} audit
 *       row records the count, the interim stand-in for the {@code CONTACT_VIEW} privacy log that
 *       is not built yet (security-privacy §5).
 *   <li>Group is the working copy (DEC-072 §7): {@code GROUP_WRITE}, or an active space OWNER or
 *       ADMIN. Others get no group.
 *   <li>Check-in is the arrival time, readable with the same access as the roster (DEC-071).
 *   <li>The operator memo (#335, DEC-075) is readable by every table reader.
 *   <li>{@code seenRevision} is the reader's own: the revision they last opened on the detail
 *       (#844).
 *   <li>Room is the latest room publication's (G5 #460, DEC-085 §10) from {@link RoomDesk},
 *       readable by every table reader like the published group the participants see.
 * </ul>
 *
 * Rows are the submitted applications in list order, the same rows as the CSV. Withdrawn applicants
 * come apart in {@code withdrawn} with who withdrew them, when and why (DEC-084 §9).
 */
@Service
public class ApplicationTableService {

  private final EventAccessGate gate;
  private final FormRepository forms;
  private final EventRepository events;
  private final ApplicationRepository applications;
  private final ApplicationTableMapper tables;
  private final ApplicationOperationRepository operations;
  private final ApplicationStatusChanges statuses;
  private final RoomDesk roomDesk;
  private final PublishedRides publishedRides;
  private final ArrivalRoster arrivals;
  private final CheckInToday today;
  private final ApplicationSeenRevisions seen;
  private final EventUserPermissionRepository permissions;
  private final AuditLogRepository auditLogs;
  private final JsonMapper json;
  private final Clock clock;
  private final CapacityService capacity;

  public ApplicationTableService(
      EventAccessGate gate,
      FormRepository forms,
      EventRepository events,
      ApplicationRepository applications,
      ApplicationTableMapper tables,
      ApplicationOperationRepository operations,
      ApplicationStatusChanges statuses,
      RoomDesk roomDesk,
      PublishedRides publishedRides,
      ArrivalRoster arrivals,
      CheckInToday today,
      ApplicationSeenRevisions seen,
      EventUserPermissionRepository permissions,
      AuditLogRepository auditLogs,
      JsonMapper json,
      Clock clock,
      CapacityService capacity) {
    this.gate = gate;
    this.forms = forms;
    this.events = events;
    this.applications = applications;
    this.tables = tables;
    this.operations = operations;
    this.statuses = statuses;
    this.roomDesk = roomDesk;
    this.publishedRides = publishedRides;
    this.arrivals = arrivals;
    this.today = today;
    this.seen = seen;
    this.permissions = permissions;
    this.auditLogs = auditLogs;
    this.json = json;
    this.clock = clock;
    this.capacity = capacity;
  }

  @Transactional
  public ApplicationTable read(UUID actorId, UUID eventId) {
    return read(actorId, eventId, true);
  }

  /**
   * The same rows without the phone questions for anyone, for AI에게 묻기 (DEC-193): it never shows a
   * contact, so nothing is recorded as viewed.
   */
  @Transactional(readOnly = true)
  public ApplicationTable readWithoutContacts(UUID actorId, UUID eventId) {
    return read(actorId, eventId, false);
  }

  private ApplicationTable read(UUID actorId, UUID eventId, boolean contacts) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    boolean spaceAdmin = opened.membership().seesEveryEvent();
    if (!allows(opened, actorId, Permission.PARTICIPANT_READ) && !spaceAdmin) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    boolean contactVisible =
        contacts && allows(opened, actorId, Permission.PARTICIPANT_CONTACT_READ);
    boolean groupVisible = allows(opened, actorId, Permission.GROUP_WRITE) || spaceAdmin;
    UUID spaceId = opened.location().spaceId();

    FormRow form = forms.findByEvent(spaceId, eventId).orElse(null);
    UUID formId = form == null ? null : form.id();
    List<FormFieldRow> fields =
        formId == null ? List.of() : forms.findFields(spaceId, eventId, formId);
    AttendedSlots attended =
        AttendedSlots.of(
            form == null ? null : form.setup(),
            fields,
            events.findWords(spaceId, eventId).meeting().word,
            json);
    List<ApplicationTable.Column> columns = new ArrayList<>();
    Set<UUID> shown = new HashSet<>();
    boolean anyContact = false;
    for (FormFieldRow field : fields) {
      JsonNode config = field.config() == null ? null : json.readTree(field.config());
      boolean contact = isPhone(field, config);
      if (contact && !contactVisible) {
        continue;
      }
      anyContact |= contact;
      shown.add(field.fieldId());
      columns.add(
          new ApplicationTable.Column(
              field.fieldId(),
              field.kind(),
              field.systemKey(),
              field.presetKey(),
              field.label(),
              field.position(),
              field.answerType(),
              field.hidden(),
              config,
              contact));
    }

    Map<UUID, Map<UUID, JsonNode>> answers = new HashMap<>();
    Map<UUID, Map<UUID, JsonNode>> all = new HashMap<>();
    for (ExportAnswerRow answer : applications.listSubmittedAnswers(spaceId, eventId)) {
      JsonNode value = json.readTree(answer.value());
      all.computeIfAbsent(answer.applicationId(), id -> new HashMap<>())
          .put(answer.fieldId(), value);
      if (!shown.contains(answer.fieldId())) {
        continue;
      }
      answers
          .computeIfAbsent(answer.applicationId(), id -> new LinkedHashMap<>())
          .put(answer.fieldId(), value);
    }
    Map<UUID, ApplicationTableState> states = new HashMap<>();
    for (ApplicationTableState state :
        tables.findStates(
            EventApplicationKey.of(spaceId, eventId, today.since(spaceId, eventId)))) {
      states.put(state.applicationId(), state);
    }

    Map<UUID, ApplicationOperation> stored = operations.byApplication(spaceId, eventId);
    RoomDesk.Stays stays = roomDesk.all(spaceId, eventId);
    PublishedRides.Placements riders = publishedRides.placements(spaceId, eventId);
    // The 현장 운영 roster's standing, read to the second like the roster (DEC-091 Follow-up 3).
    ArrivalRoster.Snapshot arrival =
        arrivals.read(
            spaceId,
            eventId,
            opened.location().zone(),
            clock.instant().truncatedTo(ChronoUnit.SECONDS));
    Map<UUID, Integer> seenRevisions = seen.byParticipant(spaceId, eventId, actorId);
    List<ApplicationTable.Row> rows = new ArrayList<>();
    for (ApplicationRow row : applications.listSubmitted(spaceId, eventId)) {
      ApplicationTableState state = states.get(row.applicationId());
      RoomDesk.Stay stay = stays.of(state == null ? null : state.participantId());
      ApplicationTable.Group group =
          groupVisible && state != null && state.groupId() != null
              ? new ApplicationTable.Group(state.groupId(), state.groupName(), state.leader())
              : null;
      rows.add(
          new ApplicationTable.Row(
              row.applicationId(),
              state == null ? null : state.participantId(),
              row.submittedAt(),
              answers.getOrDefault(row.applicationId(), Map.of()),
              group,
              state == null ? null : state.checkedInAt(),
              attended.of(all.getOrDefault(row.applicationId(), Map.of())),
              stored.getOrDefault(row.applicationId(), ApplicationOperation.empty()),
              state == null ? 1 : state.revision(),
              state == null ? null : state.revisedBy(),
              state == null ? 0 : seenRevisions.getOrDefault(state.participantId(), 0),
              state != null && state.addedByOperator(),
              stay.room() == null
                  ? null
                  : new ApplicationTable.Room(stay.room().roomId(), stay.room().name()),
              stay.lodging(),
              state == null ? null : arrival.of(state.participantId()),
              ride(riders.of(state == null ? null : state.participantId()))));
    }

    if (anyContact && !rows.isEmpty()) {
      auditLogs.save(
          spaceId,
          eventId,
          actorId,
          AuditActions.APPLICANT_CONTACTS_VIEWED,
          "{\"count\":" + rows.size() + "}",
          clock.instant());
    }
    List<ApplicationTable.Withdrawn> withdrawn = new ArrayList<>();
    for (WithdrawnRow row : statuses.withdrawn(spaceId, eventId)) {
      withdrawn.add(
          new ApplicationTable.Withdrawn(
              row.applicationId(),
              row.participantId(),
              row.name(),
              row.submittedAt(),
              row.withdrawal(),
              groupVisible ? row.previousGroup() : null,
              row.checkedInAt()));
    }
    return new ApplicationTable(
        formId,
        anyContact,
        groupVisible,
        columns,
        rows,
        slots(attended.days()),
        withdrawn,
        stays.publishedAt(),
        riders.publishedAt(),
        capacity.waiting(spaceId, eventId));
  }

  private static List<ApplicationTable.Slot> slots(List<MealSlots.Day> days) {
    if (days.isEmpty()) {
      return null;
    }
    List<ApplicationTable.Slot> out = new ArrayList<>();
    for (MealSlots.Day day : days) {
      for (MealSlots.Slot slot : day.slots()) {
        out.add(
            new ApplicationTable.Slot(
                slot.optionId(),
                day.day(),
                day.date().toString(),
                day.label(),
                slot.meal(),
                slot.label(),
                out.size()));
      }
    }
    return out;
  }

  static boolean isPhone(FormFieldRow field, JsonNode config) {
    return isPhone(field.systemKey(), field.answerType(), config);
  }

  /** A phone question: SYSTEM {@code PHONE}, or a text question with {@code format: PHONE}. */
  static boolean isPhone(String systemKey, String answerType, JsonNode config) {
    if ("PHONE".equals(systemKey)) {
      return true;
    }
    boolean text = "SHORT_TEXT".equals(answerType) || "LONG_TEXT".equals(answerType);
    return text
        && config != null
        && config.path("format").isString()
        && "PHONE".equals(config.get("format").asString());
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

  private static ApplicationTable.Ride ride(PublishedRides.PublishedRide ride) {
    return ride == null
        ? null
        : new ApplicationTable.Ride(
            ride.rideId(),
            ride.name(),
            ride.segments().stream()
                .map(segment -> new ApplicationTable.Segment(segment.rideId(), segment.name()))
                .toList());
  }
}
