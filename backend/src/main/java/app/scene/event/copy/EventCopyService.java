package app.scene.event.copy;

import app.scene.common.audit.AuditActions;
import app.scene.common.audit.AuditLogRepository;
import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.permission.Permission;
import app.scene.common.permission.PermissionEvaluator;
import app.scene.common.tenant.SpaceMembership;
import app.scene.event.EventDetail;
import app.scene.event.EventType;
import app.scene.event.OperatorEventCommandService;
import app.scene.event.copy.mapper.EventCopyMapper;
import app.scene.event.feature.EventFeatureRepository;
import app.scene.event.fee.mapper.FeeMapper;
import app.scene.event.form.FormSetup;
import app.scene.event.form.OperatorFormService;
import app.scene.event.lifecycle.EventAccessGate;
import app.scene.event.lifecycle.EventDays;
import app.scene.event.lifecycle.EventProfile;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.lifecycle.EventWords;
import app.scene.space.EventUserPermissionRepository;
import app.scene.space.EventUserRepository;
import app.scene.space.notification.SpaceNotifications;
import app.scene.space.plan.SpacePlans;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.HashMap;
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
 * Makes a new DRAFT event from the settings of a past one (#965, DEC-115), in one transaction.
 *
 * <p>Copied: the form (setup card, every question with its type, options and conditions, the
 * completion notice), the schedule working copy (stored by day, so it fits the new period; days
 * past it are left out), the slot dismissals, and the tasks with their checklists (unchecked, no
 * assignee, status {@code TODO}, dates moved by the days between the two start dates). Optional:
 * group names and rooms, without members. Not copied: participants, applications, answers,
 * check-ins, assignments, publications, notices, notifications, retrospectives, audit logs,
 * operators, the registration period and the accepting switches. The form setup is then fitted to
 * the new period as a period change would ({@link OperatorFormService#followPeriod}).
 *
 * <p>Who: an active space owner or admin (who may create events, DEC-077) who may also read the
 * source (effective {@code EVENT_READ}, or reading every event in the space). The new event is in
 * the source's space. The source may be in any state, including ARCHIVED and one whose personal
 * data was erased: only settings tables are read.
 */
@Service
public class EventCopyService {

  private static final int NAME_MAX = 200;
  private static final int PLACE_MAX = 200;
  private static final Set<String> KEYS =
      Set.of("name", "startDate", "endDate", "dates", "place", "eventType", "groups", "rooms");

  private final EventAccessGate gate;
  private final EventRepository events;
  private final EventUserRepository eventUsers;
  private final EventUserPermissionRepository permissions;
  private final OperatorFormService forms;
  private final EventCopyMapper copies;
  private final SpaceNotifications spaceNotifications;
  private final SpacePlans plans;
  private final AuditLogRepository audit;
  private final JsonMapper json;
  private final EventFeatureRepository features;
  private final FeeMapper fees;
  private final Clock clock;

  public EventCopyService(
      EventAccessGate gate,
      EventRepository events,
      EventUserRepository eventUsers,
      EventUserPermissionRepository permissions,
      OperatorFormService forms,
      EventCopyMapper copies,
      SpaceNotifications spaceNotifications,
      SpacePlans plans,
      AuditLogRepository audit,
      JsonMapper json,
      EventFeatureRepository features,
      FeeMapper fees,
      Clock clock) {
    this.gate = gate;
    this.events = events;
    this.eventUsers = eventUsers;
    this.permissions = permissions;
    this.forms = forms;
    this.copies = copies;
    this.spaceNotifications = spaceNotifications;
    this.plans = plans;
    this.audit = audit;
    this.json = json;
    this.features = features;
    this.fees = fees;
    this.clock = clock;
  }

  @Transactional
  public EventDetail copy(UUID actorId, UUID sourceEventId, JsonNode body) {
    EventAccessGate.Opened opened = gate.open(actorId, sourceEventId);
    if (!mayRead(opened, actorId)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    SpaceMembership membership = opened.membership();
    if (membership.kind() != SpaceMembership.Kind.ACTIVE || !membership.mayCreateEvents()) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    CopyRequest request = parse(body);
    UUID spaceId = opened.location().spaceId();
    EventProfile source =
        events
            .findProfile(sourceEventId)
            .orElseThrow(() -> new SceneException(ErrorCode.RESOURCE_NOT_FOUND));
    SourceForm sourceForm = copies.findForm(spaceId, sourceEventId);
    // #1324: the copy runs on the days it is given; a source on days apart does not pass its gaps
    // on.
    EventDays period =
        request.days() != null
            ? request.days()
            : EventDays.range(request.startDate(), request.endDate());
    int days = period.count();
    if (sourceForm != null && sourceForm.setup() != null && days > FormSetup.DAYS_MAX) {
      // The setup card holds at most DAYS_MAX days (DEC-070), as on a period change.
      throw field("endDate");
    }
    plans.ensureCanCreateEvent(spaceId);

    UUID eventId = UUID.randomUUID();
    if (events.save(
            eventId,
            spaceId,
            request.name(),
            request.startDate(),
            request.endDate(),
            period.stored(),
            request.place(),
            request.eventType() == null ? null : request.eventType().name(),
            // DEC-131: a copy happens where the source happened, so it keeps the source's zone.
            source.zone().getId())
        != 1) {
      throw new IllegalStateException("event was not stored");
    }
    // #1302: the copied form asks the source's 또래 question, so the copy keeps the source's words.
    if (!source.words().equals(EventWords.DEFAULT)
        && events.updateWords(spaceId, eventId, source.words()) != 1) {
      throw new IllegalStateException("event words were not stored");
    }
    if (eventUsers.saveOwner(spaceId, eventId, actorId) != 1) {
      throw new IllegalStateException("event owner was not stored");
    }
    // #1305: 날마다 도착·귀가 carries over, like the features.
    if (source.checkInDaily()) {
      events.updateCheckInDaily(spaceId, eventId, true);
    }
    Instant now = clock.instant().truncatedTo(ChronoUnit.MICROS);
    // DEC-120: the new event uses the same features as the source.
    features.copy(spaceId, sourceEventId, eventId, actorId, now);
    // DEC-132: the 입금 안내 (account) carries over; amount and deadline are set for the new event.
    fees.copySettings(spaceId, sourceEventId, eventId, actorId, now);

    int fields = 0;
    if (sourceForm != null) {
      fields = copyForm(spaceId, sourceEventId, eventId, sourceForm);
    }
    int scheduleItems =
        copies.copyScheduleItems(spaceId, sourceEventId, eventId, days, actorId, now);
    copies.copySlotDismissals(spaceId, sourceEventId, eventId, actorId, now);
    if (scheduleItems > 0) {
      copies.insertScheduleBoard(spaceId, eventId, now);
    }
    if (sourceForm != null && sourceForm.setup() != null) {
      // Dated wording, option groups and generatedFor follow the new period; the day table fits
      // the new day count; missing meal and worship slots fill the schedule (DEC-090).
      forms.followPeriod(spaceId, eventId, actorId, period);
    }
    int tasks = copyTasks(spaceId, sourceEventId, eventId, source.startDate(), request.startDate());
    int groups = 0;
    if (request.groups()) {
      groups = copies.copyGroups(spaceId, sourceEventId, eventId, actorId, now);
      if (groups > 0) {
        copies.insertGroupBoard(spaceId, eventId, now);
      }
    }
    int rooms = 0;
    if (request.rooms()) {
      rooms = copies.copyRooms(spaceId, sourceEventId, eventId, actorId, now);
      if (rooms > 0) {
        copies.insertRoomBoard(spaceId, eventId, now);
      }
    }

    Map<String, Object> detail = new LinkedHashMap<>();
    detail.put("sourceEventId", sourceEventId.toString());
    detail.put("fields", fields);
    detail.put("scheduleItems", scheduleItems);
    detail.put("tasks", tasks);
    detail.put("groups", groups);
    detail.put("rooms", rooms);
    audit.save(
        spaceId, eventId, actorId, AuditActions.EVENT_COPIED, json.writeValueAsString(detail), now);
    spaceNotifications.eventCreated(spaceId, actorId, eventId, request.name());
    return OperatorEventCommandService.detail(
        events
            .findProfile(eventId)
            .orElseThrow(() -> new IllegalStateException("event disappeared after it was copied")),
        features);
  }

  /**
   * The form row and every question under new ids. A condition points at a question by id, in the
   * question itself or in one of its options, so the old ids are replaced in both. The source
   * questions are UUIDs, which do not occur in any other text of a field.
   */
  private int copyForm(UUID spaceId, UUID sourceEventId, UUID eventId, SourceForm source) {
    UUID formId = UUID.randomUUID();
    if (copies.insertForm(formId, spaceId, eventId, source.setup(), source.completionNotice())
        != 1) {
      throw new IllegalStateException("form was not stored");
    }
    List<SourceField> fields = copies.findFields(spaceId, sourceEventId, source.id());
    Map<String, String> ids = new HashMap<>();
    for (SourceField field : fields) {
      ids.put(field.id().toString(), UUID.randomUUID().toString());
    }
    for (SourceField field : fields) {
      if (copies.insertField(
              UUID.fromString(ids.get(field.id().toString())),
              spaceId,
              eventId,
              formId,
              field,
              remap(field.config(), ids),
              remap(field.showWhen(), ids))
          != 1) {
        throw new IllegalStateException("field was not stored");
      }
    }
    return fields.size();
  }

  private static String remap(String text, Map<String, String> ids) {
    if (text == null) {
      return null;
    }
    String result = text;
    for (Map.Entry<String, String> id : ids.entrySet()) {
      result = result.replace(id.getKey(), id.getValue());
    }
    return result;
  }

  private int copyTasks(
      UUID spaceId, UUID sourceEventId, UUID eventId, LocalDate sourceStart, LocalDate start) {
    Long shift = sourceStart == null ? null : ChronoUnit.DAYS.between(sourceStart, start);
    List<SourceTask> tasks = copies.findTasks(spaceId, sourceEventId);
    for (SourceTask task : tasks) {
      UUID taskId = UUID.randomUUID();
      boolean dated = shift != null;
      if (copies.insertTask(
              taskId,
              spaceId,
              eventId,
              task.title(),
              task.description(),
              dated && task.startDate() != null ? task.startDate().plusDays(shift) : null,
              dated && task.dueDate() != null ? task.dueDate().plusDays(shift) : null,
              dated ? task.startTime() : null,
              dated ? task.dueTime() : null,
              task.starred())
          != 1) {
        throw new IllegalStateException("task was not stored");
      }
      copies.copyChecklist(spaceId, sourceEventId, task.id(), eventId, taskId);
    }
    return tasks.size();
  }

  private boolean mayRead(EventAccessGate.Opened opened, UUID actorId) {
    if (opened.eventRole() != null) {
      String effect =
          permissions
              .findEffect(
                  opened.location().spaceId(),
                  opened.location().id(),
                  actorId,
                  Permission.EVENT_READ.name())
              .orElse(null);
      if (PermissionEvaluator.allows(
          Permission.EVENT_READ, opened.eventRole(), opened.authorityEnded(), effect)) {
        return true;
      }
    }
    return opened.membership().seesEveryEvent();
  }

  /**
   * {@code name}, {@code startDate} and {@code endDate} are required; {@code place} and {@code
   * eventType} as on create; {@code groups} and {@code rooms} are optional booleans (default
   * false). Any other key is refused.
   */
  private static CopyRequest parse(JsonNode body) {
    if (body == null || !body.isObject()) {
      throw field("name");
    }
    for (String key : body.propertyNames()) {
      if (!KEYS.contains(key)) {
        throw field(key);
      }
    }
    String name = name(body.get("name"));
    LocalDate start = date(body.get("startDate"), "startDate");
    LocalDate end = date(body.get("endDate"), "endDate");
    if (start == null) {
      throw field("startDate");
    }
    if (end == null || end.isBefore(start)) {
      throw field("endDate");
    }
    return new CopyRequest(
        name,
        start,
        end,
        body.has("dates") && !body.get("dates").isNull()
            ? OperatorEventCommandService.parseDays(body.get("dates"), start, end)
            : null,
        place(body.get("place")),
        eventType(body.get("eventType")),
        flag(body.get("groups"), "groups"),
        flag(body.get("rooms"), "rooms"));
  }

  private static String name(JsonNode node) {
    if (node == null || !node.isString()) {
      throw field("name");
    }
    String name = node.asString().strip();
    if (name.isEmpty() || name.length() > NAME_MAX) {
      throw field("name");
    }
    return name;
  }

  private static LocalDate date(JsonNode node, String name) {
    if (node == null || node.isNull()) {
      return null;
    }
    if (!node.isString()) {
      throw field(name);
    }
    try {
      return LocalDate.parse(node.asString());
    } catch (DateTimeParseException exception) {
      throw field(name);
    }
  }

  private static String place(JsonNode node) {
    if (node == null || node.isNull()) {
      return null;
    }
    if (!node.isString()) {
      throw field("place");
    }
    String place = node.asString().strip();
    if (place.isEmpty()) {
      return null;
    }
    if (place.length() > PLACE_MAX) {
      throw field("place");
    }
    return place;
  }

  private static EventType eventType(JsonNode node) {
    if (node == null || node.isNull()) {
      return null;
    }
    if (!node.isString()) {
      throw field("eventType");
    }
    for (EventType type : EventType.values()) {
      if (type.name().equals(node.asString())) {
        return type;
      }
    }
    throw field("eventType");
  }

  private static boolean flag(JsonNode node, String name) {
    if (node == null || node.isNull()) {
      return false;
    }
    if (!node.isBoolean()) {
      throw field(name);
    }
    return node.booleanValue();
  }

  private static SceneException field(String name) {
    return new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", name));
  }
}
