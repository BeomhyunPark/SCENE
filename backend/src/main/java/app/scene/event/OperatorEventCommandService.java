package app.scene.event;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.permission.Permission;
import app.scene.common.permission.PermissionEvaluator;
import app.scene.common.tenant.OperatorAccess;
import app.scene.common.tenant.SpaceMembership;
import app.scene.common.web.ItemPage;
import app.scene.common.web.PageRequest;
import app.scene.common.web.SortOrder;
import app.scene.common.web.Sorts;
import app.scene.event.feature.EventFeature;
import app.scene.event.feature.EventFeatureRepository;
import app.scene.event.feed.FeedArea;
import app.scene.event.feed.ParticipantFeedVersions;
import app.scene.event.form.FormRepository;
import app.scene.event.form.FormRow;
import app.scene.event.form.OperatorFormService;
import app.scene.event.group.GroupService;
import app.scene.event.lifecycle.DraftReturn;
import app.scene.event.lifecycle.EventAccessGate;
import app.scene.event.lifecycle.EventDays;
import app.scene.event.lifecycle.EventListRow;
import app.scene.event.lifecycle.EventProfile;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.lifecycle.EventWords;
import app.scene.event.lifecycle.EventWriteGuard;
import app.scene.event.lifecycle.EventZone;
import app.scene.event.lifecycle.OperatedEventRow;
import app.scene.event.team.PlacementRow;
import app.scene.event.team.TeamScope;
import app.scene.space.EventUserPermissionRepository;
import app.scene.space.EventUserRepository;
import app.scene.space.notification.SpaceNotifications;
import app.scene.space.plan.SpacePlans;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;

/**
 * Create, list, and patch (name, period, place) on the existing {@code events} row. The
 * architecture lists {@code EVENT_CREATE} as a candidate and does not say who may create. An active
 * space owner or admin may open an event; an active member gets {@code FORBIDDEN} (DEC-077). The
 * creator is stored as {@code event_users} OWNER in the same transaction. {@code EVENT_CREATE} is
 * not a permission key. {@code Idempotency-Key} is not read. {@code lifecycleStatus} is not
 * writable here. A space owner or admin may read every event in the space and is not given an
 * {@code event_users} row. A patch needs effective {@code EVENT_UPDATE}.
 */
@Service
public class OperatorEventCommandService {

  private static final int NAME_MAX = 200;
  private static final int PLACE_MAX = 200;
  private static final Set<String> CREATE_KEYS =
      Set.of(
          "name",
          "startDate",
          "endDate",
          "dates",
          "place",
          "eventType",
          "timeZone",
          "checkInDaily",
          "words");
  private static final Set<String> PATCH_KEYS =
      Set.of(
          "name",
          "startDate",
          "endDate",
          "dates",
          "place",
          "eventType",
          "timeZone",
          "checkInDaily",
          "words",
          "confirmCheckInReset");
  private static final Set<String> WORD_KEYS = Set.of("cohort", "meeting", "group");

  private final OperatorAccess access;
  private final EventAccessGate gate;
  private final EventRepository events;
  private final EventUserRepository eventUsers;
  private final EventUserPermissionRepository permissions;
  private final ParticipantFeedVersions feedVersions;
  private final FormRepository formRows;
  private final OperatorFormService forms;
  private final SpaceNotifications spaceNotifications;
  private final SpacePlans plans;
  private final DraftReturn draftReturn;
  private final EventFeatureRepository features;
  private final Clock clock;

  private final TeamScope teams;
  private final GroupService groups;

  public OperatorEventCommandService(
      OperatorAccess access,
      EventAccessGate gate,
      EventRepository events,
      EventUserRepository eventUsers,
      EventUserPermissionRepository permissions,
      ParticipantFeedVersions feedVersions,
      FormRepository formRows,
      OperatorFormService forms,
      SpaceNotifications spaceNotifications,
      SpacePlans plans,
      DraftReturn draftReturn,
      EventFeatureRepository features,
      Clock clock,
      TeamScope teams,
      GroupService groups) {
    this.teams = teams;
    this.groups = groups;
    this.access = access;
    this.gate = gate;
    this.events = events;
    this.eventUsers = eventUsers;
    this.permissions = permissions;
    this.feedVersions = feedVersions;
    this.formRows = formRows;
    this.forms = forms;
    this.spaceNotifications = spaceNotifications;
    this.plans = plans;
    this.draftReturn = draftReturn;
    this.features = features;
    this.clock = clock;
  }

  /**
   * Who may create an event, and whether the plan has room for one: {@link #create}'s own refusals,
   * asked before the AI reads a plan for it (DEC-191).
   */
  @Transactional(readOnly = true)
  public void ensureMayCreate(UUID actorId, UUID spaceId) {
    requireCreator(actorId, spaceId);
    plans.ensureCanCreateEvent(spaceId);
  }

  private void requireCreator(UUID actorId, UUID spaceId) {
    if (!requireActiveMember(actorId, spaceId).mayCreateEvents()) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
  }

  @Transactional
  public EventDetail create(UUID actorId, UUID spaceId, JsonNode body) {
    requireCreator(actorId, spaceId);
    ParsedCreate parsed = parseCreate(body);
    plans.ensureCanCreateEvent(spaceId);
    UUID eventId = UUID.randomUUID();
    if (events.save(
            eventId,
            spaceId,
            parsed.name(),
            parsed.startDate(),
            parsed.endDate(),
            parsed.days().stored(),
            parsed.place(),
            parsed.eventType() == null ? null : parsed.eventType().name(),
            parsed.timeZone())
        != 1) {
      throw new IllegalStateException("event was not stored");
    }
    // #1302: the words the screen proposed for the kind; an event without them reads 또래·집회·조.
    if (!parsed.words().equals(EventWords.DEFAULT)
        && events.updateWords(spaceId, eventId, parsed.words()) != 1) {
      throw new IllegalStateException("event words were not stored");
    }
    if (eventUsers.saveOwner(spaceId, eventId, actorId) != 1) {
      throw new IllegalStateException("event owner was not stored");
    }
    if (parsed.checkInDaily()) {
      events.updateCheckInDaily(spaceId, eventId, true);
    }
    // DEC-127 (#1186, changes DEC-120 §8): a new event starts with its skeleton menus and 준비 업무
    // on, whatever its type: preparing is where every event begins. Every other feature stays off
    // until the operator turns it on in 기능 더하기; the type never turns anything on here (DEC-003).
    features.enableAll(spaceId, eventId, List.of(EventFeature.TASKS), actorId, clock.instant());
    spaceNotifications.eventCreated(spaceId, actorId, eventId, parsed.name());
    return storedDetail(eventId, "event disappeared after it was stored");
  }

  public ItemPage<EventListItem> list(
      UUID actorId, UUID spaceId, Integer page, Integer size, List<String> sort) {
    SpaceMembership membership = requireActiveMember(actorId, spaceId);
    PageRequest request = PageRequest.of(page, size);
    List<SortOrder> order = Sorts.parse(sort, EventRepository.LIST_SORTS);
    UUID operatedBy = membership.seesEveryEvent() ? null : actorId;
    long total = events.countInSpace(spaceId, operatedBy);
    List<EventListItem> items = new ArrayList<>();
    for (EventListRow row : events.listInSpace(spaceId, operatedBy, request, order)) {
      items.add(
          new EventListItem(
              row.eventId(),
              row.name(),
              row.lifecycleStatus(),
              row.startDate(),
              row.endDate(),
              row.place(),
              eventType(row.eventType()),
              row.days().apartDates()));
    }
    return ItemPage.of(items, request, total);
  }

  /**
   * Events the caller operates in any space, through an {@code event_users} row (#387). Space
   * membership is not required: an event-only collaborator (DEC-039, DEC-060) and a member who left
   * but kept access see their events here. A revoked operator has no row. A space owner's or
   * admin's read-every-event view stays on the space list and does not add rows here.
   */
  public ItemPage<OperatedEventListItem> listOperated(
      UUID actorId, Integer page, Integer size, List<String> sort) {
    PageRequest request = PageRequest.of(page, size);
    List<SortOrder> order = Sorts.parse(sort, EventRepository.LIST_SORTS);
    long total = events.countOperated(actorId);
    List<OperatedEventListItem> items = new ArrayList<>();
    for (OperatedEventRow row : events.listOperated(actorId, request, order)) {
      items.add(
          new OperatedEventListItem(
              row.eventId(),
              row.name(),
              row.lifecycleStatus(),
              row.startDate(),
              row.endDate(),
              row.place(),
              eventType(row.eventType()),
              row.spaceId(),
              row.spaceName(),
              row.eventRole(),
              row.spaceMember(),
              row.days().apartDates()));
    }
    return ItemPage.of(items, request, total);
  }

  public EventDetail read(UUID actorId, UUID eventId) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!mayRead(opened, actorId)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    // 팀 (#1273): the screens of a team STAFF show their team's menus only, of 미배정 almost none.
    PlacementRow placement = teams.placement(opened.location().spaceId(), eventId, actorId);
    return storedDetail(eventId, "event disappeared after it was opened")
        .withMyTeam(
            placement == null ? null : placement.teamId(),
            placement != null && placement.unassigned());
  }

  /**
   * Changes the name, the period, the place, the kind, or the time zone (#252, DEC-092, DEC-131,
   * #1343). The keys left out keep their value. Effective {@code EVENT_UPDATE}, no version, no
   * audit, as the name patch was. A period change is {@code EVENT_PERIOD_LOCKED} once the event's
   * form has a submitted application (the DEC-068 lock), because partial attendance answers hold
   * real dates. Otherwise the form setup, its questions, and the schedule's meal and worship items
   * follow the new period in the same transaction. An ACTIVE event whose start date moves past
   * today goes back to DRAFT and its check-ins are cancelled ({@link DraftReturn}, DEC-111 §7);
   * with check-ins the body needs {@code "confirmCheckInReset": true}. A new 또래 word is {@code
   * FIELD_LOCKED} once the form has a submitted application and otherwise rewrites the 또래 question;
   * a new 집회 word rewords the generated questions, and a new 조 word renames the groups that still
   * have their default name (#1302). A new kind is {@code FIELD_LOCKED} once the form has a
   * submitted application and otherwise rewords the generated questions; the screen sends the
   * kind's words and 도착·귀가 with it, as on create, and the server never reads the type for anything
   * else (DEC-003).
   */
  @Transactional
  public EventDetail patch(UUID actorId, UUID eventId, JsonNode body) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    requireEventUpdate(opened, actorId);
    ParsedPatch parsed = parsePatch(body);
    UUID spaceId = opened.location().spaceId();
    // The event row first, as the schedule and the setup save take it.
    EventWriteGuard.requireDataOpen(events.getForUpdate(spaceId, eventId).lifecycleStatus());
    EventProfile current =
        events
            .findProfile(eventId)
            .orElseThrow(() -> new SceneException(ErrorCode.RESOURCE_NOT_FOUND));
    String name = parsed.name() == null ? current.name() : parsed.name();
    String place = parsed.hasPlace() ? parsed.place() : current.place();
    LocalDate start = parsed.startDate() == null ? current.startDate() : parsed.startDate();
    LocalDate end = parsed.endDate() == null ? current.endDate() : parsed.endDate();
    EventDays days = parsed.startDate() == null ? current.days() : parsed.days();
    String timeZone = parsed.timeZone() == null ? current.timeZone() : parsed.timeZone();
    EventWords wordsBefore = current.words();
    EventWords words = parsed.words() == null ? wordsBefore : parsed.words().over(wordsBefore);
    boolean zoneChanged = !timeZone.equals(current.timeZone());
    boolean periodChanged =
        !Objects.equals(start, current.startDate())
            || !Objects.equals(end, current.endDate())
            || !days.equals(current.days());
    if (periodChanged) {
      requirePeriodOpen(spaceId, eventId, current, days);
    }
    Instant now = clock.instant();
    boolean returning =
        DraftReturn.returns(
            current.lifecycleStatus(), current.startDate(), start, EventZone.of(timeZone), now);
    if (returning) {
      draftReturn.requireConfirmed(spaceId, eventId, parsed.confirmCheckInReset());
    }
    boolean typeChanged =
        parsed.eventType() != null && !parsed.eventType().name().equals(current.eventType());
    if (typeChanged) {
      // #1343: a kind picked by mistake changes until the first application, as the 또래 word does;
      // the generated questions name the kind's place (DEC-128), and answers were given to them.
      forms.requireUnanswered(spaceId, eventId, "eventType");
    }
    if (words.cohort() != wordsBefore.cohort()) {
      // #1302: the 또래 question asks and checks what the word says, so it changes only before the
      // first application, as the period does (DEC-068).
      forms.requireCohortOpen(spaceId, eventId);
    }
    if (events.updateDetails(spaceId, eventId, name, start, end, days.stored(), place, timeZone)
        != 1) {
      throw new IllegalStateException("event details were not stored");
    }
    if (typeChanged && events.updateEventType(spaceId, eventId, parsed.eventType().name()) != 1) {
      throw new IllegalStateException("event type was not stored");
    }
    if (parsed.checkInDaily() != null && parsed.checkInDaily() != current.checkInDaily()) {
      events.updateCheckInDaily(spaceId, eventId, parsed.checkInDaily());
    }
    if (!words.equals(wordsBefore)) {
      if (events.updateWords(spaceId, eventId, words) != 1) {
        throw new IllegalStateException("event words were not stored");
      }
      if (words.cohort() != wordsBefore.cohort()) {
        forms.followCohort(spaceId, eventId, words.cohort());
      }
      if (words.group() != wordsBefore.group()) {
        groups.followWord(spaceId, eventId, wordsBefore.group(), words.group());
        feedVersions.bump(spaceId, eventId, FeedArea.GROUPS);
      }
    }
    if (returning) {
      draftReturn.apply(
          spaceId, eventId, actorId, current.lifecycleVersion(), current.startDate(), start, now);
    }
    if (periodChanged) {
      forms.followPeriod(spaceId, eventId, actorId, days);
    } else if (words.meeting() != wordsBefore.meeting()
        || words.group() != wordsBefore.group()
        || typeChanged) {
      // The generated questions name the slot (집회만 참석, 집회 차량), the 개인정보 동의 names the
      // group (반 배정) and the kind's place (수련회장, 캠프장, DEC-128): they follow the new word and
      // the new kind.
      forms.followWords(spaceId, eventId, actorId, days);
    }
    if (periodChanged || zoneChanged) {
      // DEC-080 §4: the participant schedule reads its dates from the event period and its times
      // from the event zone (DEC-131).
      feedVersions.bump(spaceId, eventId, FeedArea.SCHEDULE);
    }
    // DEC-080 §4: the participant home header reloads.
    feedVersions.bump(spaceId, eventId, FeedArea.HOME);
    EventProfile stored =
        events
            .findProfile(eventId)
            .orElseThrow(() -> new IllegalStateException("event disappeared after it was patched"));
    if (!returning
        && (!stored.lifecycleStatus().equals(current.lifecycleStatus())
            || stored.lifecycleVersion() != current.lifecycleVersion())) {
      throw new IllegalStateException("patch changed the lifecycle");
    }
    return detail(stored, features);
  }

  /**
   * A new period needs no submitted application; the form setup follows it in {@link
   * OperatorFormService#followPeriod}, which refuses a period its questions cannot list (#1336).
   * The first period of an event that has none is the exception (#907, DEC-092 §5): applications
   * taken without dates hold no answer that depends on a period, so it is stored whatever the form
   * has. Both dates must be empty and the form must have no setup; a period with one date, or a
   * setup that exists anyway, stays locked.
   */
  private void requirePeriodOpen(UUID spaceId, UUID eventId, EventProfile current, EventDays days) {
    FormRow form = formRows.findByEvent(spaceId, eventId).orElse(null);
    if (form == null) {
      return;
    }
    boolean firstPeriod =
        current.startDate() == null && current.endDate() == null && form.setup() == null;
    if (!firstPeriod && formRows.countSubmitted(spaceId, eventId, form.id()) > 0) {
      throw new SceneException(ErrorCode.EVENT_PERIOD_LOCKED);
    }
  }

  private SpaceMembership requireActiveMember(UUID actorId, UUID spaceId) {
    SpaceMembership membership = access.spaceMembership(actorId, spaceId);
    if (membership.kind() == SpaceMembership.Kind.ABSENT) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    if (membership.kind() != SpaceMembership.Kind.ACTIVE) {
      throw new SceneException(ErrorCode.NOT_A_MEMBER);
    }
    return membership;
  }

  /**
   * Effective {@code EVENT_READ}, or an active space owner or admin. This does not insert an
   * operator row and does not widen lifecycle reads.
   */
  private boolean mayRead(EventAccessGate.Opened opened, UUID actorId) {
    if (allows(opened, actorId, Permission.EVENT_READ)) {
      return true;
    }
    return opened.membership().seesEveryEvent();
  }

  private void requireEventUpdate(EventAccessGate.Opened opened, UUID actorId) {
    if (!allows(opened, actorId, Permission.EVENT_UPDATE)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
  }

  private boolean allows(EventAccessGate.Opened opened, UUID actorId, Permission permission) {
    if (opened.eventRole() == null) {
      return false;
    }
    UUID spaceId = opened.location().spaceId();
    UUID eventId = opened.location().id();
    String effect =
        permissions.findEffect(spaceId, eventId, actorId, permission.name()).orElse(null);
    return PermissionEvaluator.allows(
        permission, opened.eventRole(), opened.authorityEnded(), effect);
  }

  private EventDetail storedDetail(UUID eventId, String missing) {
    return detail(
        events.findProfile(eventId).orElseThrow(() -> new IllegalStateException(missing)),
        features);
  }

  /**
   * The read body of a stored event with its features (DEC-120), also used by the date shift (#916)
   * and the copy (DEC-115).
   */
  public static EventDetail detail(EventProfile profile, EventFeatureRepository features) {
    return new EventDetail(
        profile.eventId(),
        profile.name(),
        profile.lifecycleStatus(),
        profile.lifecycleVersion(),
        profile.startDate(),
        profile.endDate(),
        profile.place(),
        eventType(profile.eventType()),
        profile.spaceId(),
        profile.spaceName(),
        EventFeatureRepository.keys(features.find(profile.spaceId(), profile.eventId())),
        profile.zone().getId(),
        profile.checkInDaily(),
        profile.words(),
        profile.days().apartDates(),
        profile.privacyRetentionMonths());
  }

  private static EventType eventType(String raw) {
    if (raw == null) {
      return null;
    }
    return EventType.valueOf(raw);
  }

  /**
   * Create body. {@code name} is required. Period, place, and type may be omitted. Any other field,
   * including {@code lifecycleStatus}, is rejected. The stored type does not change later checks.
   */
  private static ParsedCreate parseCreate(JsonNode body) {
    if (body == null || !body.isObject()) {
      throw field("name");
    }
    for (String key : body.propertyNames()) {
      if (!CREATE_KEYS.contains(key)) {
        throw field(key);
      }
    }
    LocalDate startDate = parseDate(body.get("startDate"), "startDate");
    LocalDate endDate = parseDate(body.get("endDate"), "endDate");
    if (startDate != null && endDate != null && endDate.isBefore(startDate)) {
      throw field("endDate");
    }
    return new ParsedCreate(
        parseRequiredName(body.get("name")),
        parsePlace(body.get("place")),
        startDate,
        endDate,
        parseDays(body.get("dates"), startDate, endDate),
        parseEventType(body.get("eventType")),
        body.has("timeZone") ? parseTimeZone(body.get("timeZone")) : EventZone.DEFAULT_ID,
        Boolean.TRUE.equals(parseCheckInDaily(body.get("checkInDaily"))),
        body.has("words")
            ? parseWords(body.get("words")).over(EventWords.DEFAULT)
            : EventWords.DEFAULT);
  }

  /**
   * {@code words} (#1302): an object with any of {@code cohort} ({@code COHORT}, {@code AGE},
   * {@code GRADE}, {@code AFFILIATION}), {@code meeting} ({@code GATHERING}, {@code WORSHIP},
   * {@code SESSION}, {@code MEETING}) and {@code group} ({@code GROUP}, {@code CLASS}, {@code
   * TEAM}). A key left out keeps its value; on create that is 또래, 집회, 조.
   */
  static WordsPatch parseWords(JsonNode node) {
    if (node == null || !node.isObject() || node.isEmpty()) {
      throw field("words");
    }
    for (String key : node.propertyNames()) {
      if (!WORD_KEYS.contains(key)) {
        throw field("words." + key);
      }
    }
    return new WordsPatch(
        word(node, "cohort", EventWords.Cohort.class),
        word(node, "meeting", EventWords.Meeting.class),
        word(node, "group", EventWords.Group.class));
  }

  private static <E extends Enum<E>> E word(JsonNode words, String key, Class<E> type) {
    JsonNode node = words.get(key);
    if (node == null) {
      return null;
    }
    if (!node.isString()) {
      throw field("words." + key);
    }
    for (E value : type.getEnumConstants()) {
      if (value.name().equals(node.asString())) {
        return value;
      }
    }
    throw field("words." + key);
  }

  /** The words a body names; null keeps the value it lands on. */
  record WordsPatch(EventWords.Cohort cohort, EventWords.Meeting meeting, EventWords.Group group) {

    EventWords over(EventWords base) {
      return new EventWords(
          cohort == null ? base.cohort() : cohort,
          meeting == null ? base.meeting() : meeting,
          group == null ? base.group() : group);
    }
  }

  /** An IANA region id (DEC-131). Not nullable: an event always has a zone. */
  private static String parseTimeZone(JsonNode node) {
    if (node == null || !node.isString() || !EventZone.valid(node.asString())) {
      throw field("timeZone");
    }
    return node.asString();
  }

  private static LocalDate parseDate(JsonNode node, String name) {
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

  /**
   * {@code dates} (#1324): every date of an event on days apart, as {@code YYYY-MM-DD} strings, or
   * absent or null for every day of the period. The list needs the period beside it, starts on its
   * start date and ends on its end date; the order does not matter and a date twice counts once. A
   * list that leaves no day out is stored as the period alone, so a 수련회 stays as it was.
   */
  public static EventDays parseDays(JsonNode node, LocalDate startDate, LocalDate endDate) {
    if (node == null || node.isNull()) {
      return EventDays.range(startDate, endDate);
    }
    if (!node.isArray()
        || startDate == null
        || endDate == null
        || node.size() > EventDays.DAYS_MAX) {
      throw field("dates");
    }
    List<LocalDate> dates = new ArrayList<>();
    for (JsonNode entry : node) {
      LocalDate date = parseDate(entry, "dates");
      if (date == null || date.isBefore(startDate) || date.isAfter(endDate)) {
        throw field("dates");
      }
      dates.add(date);
    }
    EventDays days = EventDays.of(dates);
    if (!startDate.equals(days.start()) || !endDate.equals(days.end())) {
      throw field("dates");
    }
    return days;
  }

  private static String parsePlace(JsonNode node) {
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

  private static EventType parseEventType(JsonNode node) {
    if (node == null || node.isNull()) {
      return null;
    }
    if (!node.isString()) {
      throw field("eventType");
    }
    String raw = node.asString();
    for (EventType type : EventType.values()) {
      if (type.name().equals(raw)) {
        return type;
      }
    }
    throw field("eventType");
  }

  private record ParsedCreate(
      String name,
      String place,
      LocalDate startDate,
      LocalDate endDate,
      EventDays days,
      EventType eventType,
      String timeZone,
      boolean checkInDaily,
      EventWords words) {}

  /**
   * 날마다 도착·귀가 (#1305): a boolean, or absent (null). The screen sends true for a 성경학교; the server
   * stores what it is sent and never reads the type for it (DEC-003).
   */
  private static Boolean parseCheckInDaily(JsonNode node) {
    if (node == null) {
      return null;
    }
    if (!node.isBoolean()) {
      throw field("checkInDaily");
    }
    return node.booleanValue();
  }

  /**
   * Patch body: at least one of {@code name}, {@code place}, {@code eventType} (#1343, not null),
   * {@code timeZone} (an IANA region id, DEC-131), {@code words} (#1302), and the period. {@code
   * startDate} and {@code endDate} come together as dates, the end not before the start; a period
   * is not cleared. {@code place} {@code null} or blank clears it. {@code confirmCheckInReset} is
   * an optional boolean (DEC-111 §7). Any other key, including {@code lifecycleStatus}, is
   * rejected.
   */
  private static ParsedPatch parsePatch(JsonNode body) {
    if (body == null || !body.isObject() || body.isEmpty()) {
      throw field("name");
    }
    for (String key : body.propertyNames()) {
      if (!PATCH_KEYS.contains(key)) {
        throw field(key);
      }
    }
    JsonNode confirm = body.get("confirmCheckInReset");
    if (confirm != null && !confirm.isNull() && !confirm.isBoolean()) {
      throw field("confirmCheckInReset");
    }
    boolean confirmCheckInReset = confirm != null && confirm.booleanValue();
    if (!body.has("name")
        && !body.has("startDate")
        && !body.has("endDate")
        && !body.has("dates")
        && !body.has("place")
        && !body.has("eventType")
        && !body.has("timeZone")
        && !body.has("checkInDaily")
        && !body.has("words")) {
      throw field("name");
    }
    String name = body.has("name") ? parseRequiredName(body.get("name")) : null;
    LocalDate startDate = null;
    LocalDate endDate = null;
    if (body.has("startDate") || body.has("endDate")) {
      startDate = parseDate(body.get("startDate"), "startDate");
      endDate = parseDate(body.get("endDate"), "endDate");
      if (startDate == null) {
        throw field("startDate");
      }
      if (endDate == null || endDate.isBefore(startDate)) {
        throw field("endDate");
      }
    } else if (body.has("dates")) {
      throw field("dates");
    }
    EventDays days = parseDays(body.get("dates"), startDate, endDate);
    boolean hasPlace = body.has("place");
    String place = hasPlace ? parsePlace(body.get("place")) : null;
    EventType eventType = null;
    if (body.has("eventType")) {
      eventType = parseEventType(body.get("eventType"));
      if (eventType == null) {
        throw field("eventType");
      }
    }
    String timeZone = body.has("timeZone") ? parseTimeZone(body.get("timeZone")) : null;
    Boolean checkInDaily = parseCheckInDaily(body.get("checkInDaily"));
    WordsPatch words = body.has("words") ? parseWords(body.get("words")) : null;
    return new ParsedPatch(
        name,
        startDate,
        endDate,
        days,
        hasPlace,
        place,
        eventType,
        timeZone,
        checkInDaily,
        words,
        confirmCheckInReset);
  }

  private record ParsedPatch(
      String name,
      LocalDate startDate,
      LocalDate endDate,
      EventDays days,
      boolean hasPlace,
      String place,
      EventType eventType,
      String timeZone,
      Boolean checkInDaily,
      WordsPatch words,
      boolean confirmCheckInReset) {}

  private static String parseRequiredName(JsonNode nameNode) {
    if (nameNode == null || nameNode.isNull() || !nameNode.isString()) {
      throw field("name");
    }
    String name = nameNode.asString().strip();
    if (name.isEmpty() || name.length() > NAME_MAX) {
      throw field("name");
    }
    return name;
  }

  private static SceneException field(String name) {
    return new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", name));
  }
}
