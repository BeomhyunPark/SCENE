package app.scene.event.form;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.permission.Permission;
import app.scene.common.permission.PermissionEvaluator;
import app.scene.common.web.ItemPage;
import app.scene.common.web.PageRequest;
import app.scene.common.web.Sorts;
import app.scene.event.feature.EventFeatureRepository;
import app.scene.event.feed.FeedArea;
import app.scene.event.feed.ParticipantFeedVersions;
import app.scene.event.form.param.FieldValues;
import app.scene.event.lifecycle.EventAccessGate;
import app.scene.event.lifecycle.EventDays;
import app.scene.event.lifecycle.EventLocation;
import app.scene.event.lifecycle.EventProfile;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.lifecycle.EventWords;
import app.scene.event.lifecycle.EventWriteGuard;
import app.scene.event.lifecycle.EventZone;
import app.scene.event.schedule.ScheduleSlotFill;
import app.scene.space.EventUserPermissionRepository;
import java.time.Clock;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/**
 * Operator form fields on one event. §7 leaves the open/close schema OPEN and says an error
 * boundary is not a reason to add a status column. This slice stores {@code acceptingApplications}
 * because of the 2026-10-08 call. {@code FORM_CLOSED} and {@code APPLICATION_CLOSED} are not
 * returned. {@code Idempotency-Key} is not read. No audit action is written. Question types,
 * settings, conditions, and edit locks follow DEC-068 through {@link FieldRules}. The form setup
 * and its generated questions follow DEC-070 through {@link FormPreset} and {@link FormSetupPlan}.
 */
@Service
public class OperatorFormService {

  private static final int LABEL_MAX = FieldRules.LABEL_MAX;
  private static final String NAME = "NAME";
  private static final String PHONE = "PHONE";
  private static final String COHORT = "COHORT";
  private static final String OPENS_AT = "opensAt";
  private static final String CLOSES_AT = "closesAt";
  private static final Set<String> SYSTEM_KEYS = Set.of("label", "description", "config", "hidden");
  private static final Set<String> FIELD_KEYS =
      Set.of("label", "answerType", "required", "description", "config", "showWhen", "hidden");

  private final EventAccessGate gate;
  private final FormRepository forms;
  private final EventUserPermissionRepository permissions;
  private final EventRepository events;
  private final EventFeatureRepository features;
  private final JsonMapper json;
  private final ParticipantFeedVersions feedVersions;
  private final ScheduleSlotFill slotFill;
  private final Clock clock;

  public OperatorFormService(
      EventAccessGate gate,
      FormRepository forms,
      EventUserPermissionRepository permissions,
      EventRepository events,
      EventFeatureRepository features,
      JsonMapper json,
      ParticipantFeedVersions feedVersions,
      ScheduleSlotFill slotFill,
      Clock clock) {
    this.gate = gate;
    this.forms = forms;
    this.events = events;
    this.features = features;
    this.permissions = permissions;
    this.json = json;
    this.feedVersions = feedVersions;
    this.slotFill = slotFill;
    this.clock = clock;
  }

  public ItemPage<FormListItem> list(
      UUID actorId, UUID eventId, Integer page, Integer size, List<String> sort) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!mayRead(opened, actorId)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    PageRequest request = PageRequest.of(page, size);
    Sorts.parse(sort, Set.of());
    UUID spaceId = opened.location().spaceId();
    long total = forms.count(spaceId, eventId);
    List<FormListItem> items = new ArrayList<>();
    Instant now = clock.instant();
    for (FormListRow row : forms.list(spaceId, eventId, request)) {
      items.add(
          new FormListItem(
              row.formId(),
              row.acceptingApplications(),
              row.acceptingEdits(),
              RegistrationWindow.wire(row.opensAt(), opened.location().zone()),
              RegistrationWindow.wire(row.closesAt(), opened.location().zone()),
              RegistrationWindow.state(
                  RegistrationWindow.state(
                      row.acceptingApplications(), row.opensAt(), row.closesAt(), now),
                  opened.location(),
                  now)));
    }
    return ItemPage.of(items, request, total);
  }

  public FormDetail read(UUID actorId, UUID eventId, UUID formId) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    UUID spaceId = opened.location().spaceId();
    if (forms.find(spaceId, eventId, formId).isEmpty()) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    if (!mayRead(opened, actorId)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    return detail(spaceId, eventId, formId);
  }

  /** What reading an old form (DEC-175) needs to know about the event. */
  public record ImportTarget(UUID spaceId, EventWords.Cohort cohort) {}

  /** The checks of a question write without the lock, before an old form goes to the model. */
  @Transactional(readOnly = true)
  public ImportTarget openForImport(UUID actorId, UUID eventId) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    requireFormWrite(opened, actorId);
    EventWriteGuard.requireDataOpen(opened.location().lifecycleStatus());
    UUID spaceId = opened.location().spaceId();
    return new ImportTarget(spaceId, events.findWords(spaceId, eventId).cohort());
  }

  @Transactional
  public FormDetail create(UUID actorId, UUID eventId, JsonNode body) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    requireFormWrite(opened, actorId);
    String customLabel = parseCustomLabel(body);
    UUID spaceId = opened.location().spaceId();
    if (forms.findByEvent(spaceId, eventId).isPresent()) {
      throw new SceneException(ErrorCode.CONFLICT);
    }
    UUID formId = UUID.randomUUID();
    try {
      if (forms.save(formId, spaceId, eventId) != 1) {
        throw new IllegalStateException("form was not stored");
      }
      saveSystem(spaceId, eventId, formId, NAME, "이름", null, 0);
      saveSystem(spaceId, eventId, formId, PHONE, "전화", null, 1);
      // #1302: 또래, 나이, 학년 or 소속, as the event calls it.
      EventWords.Cohort cohort = events.findWords(spaceId, eventId).cohort();
      saveSystem(
          spaceId,
          eventId,
          formId,
          COHORT,
          cohort.label,
          cohort.description,
          FieldRules.cohortConfig(cohort),
          2);
      if (customLabel != null) {
        saveCustom(spaceId, eventId, formId, customLabel, 3);
      }
    } catch (DataIntegrityViolationException exception) {
      throw constraint(exception);
    }
    return detail(spaceId, eventId, formId);
  }

  @Transactional
  public FormDetail updateAccepting(UUID actorId, UUID eventId, UUID formId, JsonNode body) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    UUID spaceId = opened.location().spaceId();
    FormRow current =
        forms
            .find(spaceId, eventId, formId)
            .orElseThrow(() -> new SceneException(ErrorCode.RESOURCE_NOT_FOUND));
    requireFormWrite(opened, actorId);
    if (body != null && body.isObject() && (body.has(OPENS_AT) || body.has(CLOSES_AT))) {
      return updatePeriod(opened, current, body);
    }
    Boolean accepting = parseSwitch(body, "acceptingApplications");
    Boolean edits = parseSwitch(body, "acceptingEdits");
    if (accepting == null && edits == null) {
      throw field("acceptingApplications");
    }
    boolean opening = Boolean.TRUE.equals(accepting) || Boolean.TRUE.equals(edits);
    if (opening && RegistrationWindow.ended(opened.location().lifecycleStatus())) {
      throw new SceneException(ErrorCode.INVALID_STATE_TRANSITION);
    }
    if (Boolean.TRUE.equals(accepting)) {
      requirePeriodToOpen(spaceId, eventId, current);
    }
    if (forms.updateAccepting(spaceId, eventId, formId, accepting, edits) != 1) {
      throw new IllegalStateException("form acceptance was not stored");
    }
    if (Boolean.TRUE.equals(accepting)) {
      openNow(current);
    } else if (Boolean.FALSE.equals(accepting)) {
      cancelOpening(current);
    }
    return detail(spaceId, eventId, formId);
  }

  /**
   * Opening applications needs the event's start and end date (#907): the period locks once an
   * application is in (DEC-092 §5), so it is fixed before the first one. A form that is open right
   * now (one that took applications before this rule) is not closed by it, so its own saves go on.
   */
  private void requirePeriodToOpen(UUID spaceId, UUID eventId, FormRow current) {
    if (RegistrationWindow.open(current, clock.instant())) {
      return;
    }
    EventProfile profile =
        events
            .findProfile(eventId)
            .orElseThrow(() -> new SceneException(ErrorCode.RESOURCE_NOT_FOUND));
    if (profile.startDate() == null || profile.endDate() == null) {
      throw new SceneException(ErrorCode.CONFLICT, Map.of("reason", "EVENT_PERIOD_REQUIRED"));
    }
  }

  /**
   * "신청 닫기·예약 취소" (#698): an opening time still ahead is cleared, so a cancelled reservation leaves
   * only the period the screen shows and "신청 열기" keeps. A closing time stays.
   */
  private void cancelOpening(FormRow form) {
    if (form.opensAt() == null || !clock.instant().isBefore(form.opensAt())) {
      return;
    }
    if (forms.updatePeriod(form.spaceId(), form.eventId(), form.id(), false, null, form.closesAt())
        != 1) {
      throw new IllegalStateException("form period was not stored");
    }
  }

  /**
   * "신청 열기" opens now (DEC-095 §3): an opening time still ahead and a closing time already passed
   * are cleared, and a closing time still ahead stays.
   */
  private void openNow(FormRow form) {
    Instant now = clock.instant();
    Instant opensAt =
        form.opensAt() != null && now.isBefore(form.opensAt()) ? null : form.opensAt();
    Instant closesAt =
        form.closesAt() != null && !now.isBefore(form.closesAt()) ? null : form.closesAt();
    if (Objects.equals(opensAt, form.opensAt()) && Objects.equals(closesAt, form.closesAt())) {
      return;
    }
    if (forms.updatePeriod(form.spaceId(), form.eventId(), form.id(), true, opensAt, closesAt)
        != 1) {
      throw new IllegalStateException("form period was not stored");
    }
  }

  /**
   * Saving the registration period (DEC-095 §3). Both keys come together and without the switches.
   * A time turns the switch on (a reservation) and needs an event that has not ended (DRAFT or
   * ACTIVE, DEC-111 §2). Two nulls clear the period and keep the form as open or closed as it is
   * right now.
   */
  private FormDetail updatePeriod(EventAccessGate.Opened opened, FormRow current, JsonNode body) {
    for (String key : body.propertyNames()) {
      if (!OPENS_AT.equals(key) && !CLOSES_AT.equals(key)) {
        throw field(key);
      }
    }
    if (!body.has(OPENS_AT)) {
      throw field(OPENS_AT);
    }
    if (!body.has(CLOSES_AT)) {
      throw field(CLOSES_AT);
    }
    Instant opensAt = parseTime(body.get(OPENS_AT), OPENS_AT);
    Instant closesAt = parseTime(body.get(CLOSES_AT), CLOSES_AT);
    Instant now = clock.instant();
    if (closesAt != null
        && (!now.isBefore(closesAt) || (opensAt != null && !opensAt.isBefore(closesAt)))) {
      throw field(CLOSES_AT);
    }
    boolean accepting;
    if (opensAt == null && closesAt == null) {
      accepting = RegistrationWindow.open(current, now);
    } else {
      if (RegistrationWindow.ended(opened.location().lifecycleStatus())) {
        throw new SceneException(ErrorCode.INVALID_STATE_TRANSITION);
      }
      requirePeriodToOpen(current.spaceId(), current.eventId(), current);
      accepting = true;
    }
    UUID spaceId = current.spaceId();
    if (forms.updatePeriod(spaceId, current.eventId(), current.id(), accepting, opensAt, closesAt)
        != 1) {
      throw new IllegalStateException("form period was not stored");
    }
    return detail(spaceId, current.eventId(), current.id());
  }

  /** An ISO-8601 time with an offset, or null. Kept to the minute. */
  private static Instant parseTime(JsonNode value, String name) {
    if (value == null || value.isNull()) {
      return null;
    }
    if (!value.isString()) {
      throw field(name);
    }
    try {
      return OffsetDateTime.parse(value.asString()).toInstant().truncatedTo(ChronoUnit.MINUTES);
    } catch (DateTimeParseException exception) {
      throw field(name);
    }
  }

  @Transactional
  public FormDetail addField(UUID actorId, UUID eventId, UUID formId, JsonNode body) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    UUID spaceId = opened.location().spaceId();
    if (forms.find(spaceId, eventId, formId).isEmpty()) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    requireFormWrite(opened, actorId);
    requireDataOpen(spaceId, eventId);
    if (body == null || !body.isObject()) {
      throw FieldRules.invalid("label");
    }
    allowKeys(body, FIELD_KEYS);
    String label = FieldRules.label(body.get("label"));
    AnswerType type =
        body.has("answerType")
            ? FieldRules.answerType(body.get("answerType"))
            : AnswerType.SHORT_TEXT;
    boolean required = body.has("required") && FieldRules.bool(body.get("required"), "required");
    String description = FieldRules.description(body.get("description"));
    ObjectNode config = FieldRules.config(type, body.get("config"), null);
    JsonNode showWhen = FieldRules.showWhen(body.get("showWhen"), "showWhen");
    boolean hidden = body.has("hidden") && FieldRules.bool(body.get("hidden"), "hidden");
    List<FieldDefinition> current = definitions(spaceId, eventId, formId);
    if (current.size() >= FieldRules.FIELDS_MAX) {
      throw FieldRules.invalid("fields");
    }
    FieldDefinition next =
        FieldDefinition.custom(
            UUID.randomUUID(),
            label,
            forms.nextPosition(spaceId, eventId, formId),
            type,
            required,
            description,
            config,
            showWhen,
            hidden);
    List<FieldDefinition> all = new ArrayList<>(current);
    all.add(next);
    FieldRules.checkConditions(all);
    if (forms.saveField(
            next.fieldId(),
            spaceId,
            eventId,
            formId,
            FieldDefinition.CUSTOM,
            null,
            label,
            next.position(),
            values(next))
        != 1) {
      throw new IllegalStateException("custom field was not stored");
    }
    return detail(spaceId, eventId, formId);
  }

  /**
   * Partial update. A SYSTEM field takes its wording only: {@code label}, {@code description}, and
   * {@code config.placeholder}; 또래 also takes {@code hidden} (DEC-070). A generated question takes
   * wording, {@code required}, and {@code hidden}; a change to its type, conditions, or option set
   * is a {@code CONFLICT}. Once the form has a submitted application, a type change, an option
   * removal, any condition change, and a change that narrows what the question accepts (its time
   * turned on or off, 기타 off, a lower 글자 수, a tighter range or format) are {@code FIELD_LOCKED}
   * (DEC-068, #1018). A generated question's own check stays a {@code CONFLICT}.
   */
  @Transactional
  public FormDetail patchField(
      UUID actorId, UUID eventId, UUID formId, UUID fieldId, JsonNode body) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    UUID spaceId = opened.location().spaceId();
    if (forms.find(spaceId, eventId, formId).isEmpty()
        || forms.findField(spaceId, eventId, formId, fieldId).isEmpty()) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    requireFormWrite(opened, actorId);
    requireDataOpen(spaceId, eventId);
    if (body == null || !body.isObject() || body.isEmpty()) {
      throw FieldRules.invalid("label");
    }
    List<FieldDefinition> current = definitions(spaceId, eventId, formId);
    FieldDefinition before = find(current, fieldId);
    allowKeys(body, before.isSystem() ? SYSTEM_KEYS : FIELD_KEYS);
    String label = body.has("label") ? FieldRules.label(body.get("label")) : before.label();
    if (before.isSystem()) {
      boolean hide = body.has("hidden") && FieldRules.bool(body.get("hidden"), "hidden");
      if (hide && !COHORT.equals(before.systemKey())) {
        throw new SceneException(ErrorCode.CONFLICT);
      }
      FieldDefinition next =
          new FieldDefinition(
              fieldId,
              before.kind(),
              before.systemKey(),
              label,
              before.position(),
              before.answerType(),
              true,
              body.has("description")
                  ? FieldRules.description(body.get("description"))
                  : before.description(),
              body.has("config")
                  ? FieldRules.systemPlaceholder(before.config(), body.get("config"))
                  : before.config(),
              before.showWhen(),
              body.has("hidden") ? hide : before.hidden(),
              null,
              null);
      if (forms.update(spaceId, eventId, formId, fieldId, label, values(next)) != 1) {
        throw new IllegalStateException("system field was not stored");
      }
      return detail(spaceId, eventId, formId);
    }
    boolean locked = forms.countSubmitted(spaceId, eventId, formId) > 0;
    AnswerType type =
        body.has("answerType")
            ? FieldRules.answerType(body.get("answerType"))
            : before.answerType();
    if (before.isPreset() && type != before.answerType()) {
      throw new SceneException(ErrorCode.CONFLICT);
    }
    if (locked && type != before.answerType()) {
      throw new SceneException(ErrorCode.FIELD_LOCKED);
    }
    ObjectNode config = before.config();
    if (body.has("config") || type != before.answerType()) {
      config = FieldRules.config(type, body.get("config"), before);
      if (locked
          && (FieldRules.removesOption(before, config)
              || FieldRules.changesOptionCondition(before, config)
              || (!before.isPreset() && FieldRules.narrowsStoredAnswers(before, config)))) {
        throw new SceneException(ErrorCode.FIELD_LOCKED);
      }
    }
    JsonNode showWhen =
        body.has("showWhen")
            ? FieldRules.showWhen(body.get("showWhen"), "showWhen")
            : before.showWhen();
    if (locked && !Objects.equals(showWhen, before.showWhen())) {
      throw new SceneException(ErrorCode.FIELD_LOCKED);
    }
    boolean hidden =
        body.has("hidden") ? FieldRules.bool(body.get("hidden"), "hidden") : before.hidden();
    if (before.isPreset()
        && (!Objects.equals(showWhen, before.showWhen())
            || !FieldRules.sameStructure(before.config(), config)
            || (!hidden && !before.presetActive()))) {
      // The form setup owns a generated question's structure and whether it is on (DEC-070).
      throw new SceneException(ErrorCode.CONFLICT);
    }
    FieldDefinition next =
        new FieldDefinition(
            fieldId,
            before.kind(),
            null,
            label,
            before.position(),
            type,
            body.has("required")
                ? FieldRules.bool(body.get("required"), "required")
                : before.required(),
            body.has("description")
                ? FieldRules.description(body.get("description"))
                : before.description(),
            config,
            showWhen,
            hidden,
            before.presetKey(),
            before.presetState());
    List<FieldDefinition> all = new ArrayList<>();
    for (FieldDefinition field : current) {
      all.add(field.fieldId().equals(fieldId) ? next : field);
    }
    FieldRules.checkConditions(all);
    if (forms.update(spaceId, eventId, formId, fieldId, label, values(next)) != 1) {
      throw new IllegalStateException("field was not stored");
    }
    return detail(spaceId, eventId, formId);
  }

  /** The body lists every field id once, in the new order. Conditions must still point earlier. */
  @Transactional
  public FormDetail reorderFields(UUID actorId, UUID eventId, UUID formId, JsonNode body) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    UUID spaceId = opened.location().spaceId();
    if (forms.find(spaceId, eventId, formId).isEmpty()) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    requireFormWrite(opened, actorId);
    requireDataOpen(spaceId, eventId);
    if (body == null || !body.isObject()) {
      throw FieldRules.invalid("fieldIds");
    }
    allowKeys(body, Set.of("fieldIds"));
    JsonNode ids = body.get("fieldIds");
    List<FieldDefinition> current = definitions(spaceId, eventId, formId);
    if (ids == null || !ids.isArray() || ids.size() != current.size()) {
      throw FieldRules.invalid("fieldIds");
    }
    Map<UUID, FieldDefinition> byId = new HashMap<>();
    for (FieldDefinition field : current) {
      byId.put(field.fieldId(), field);
    }
    List<FieldDefinition> ordered = new ArrayList<>();
    for (JsonNode id : ids) {
      UUID parsed = id.isString() ? FieldRules.uuid(id.asString()) : null;
      FieldDefinition field = parsed == null ? null : byId.remove(parsed);
      if (field == null) {
        throw FieldRules.invalid("fieldIds");
      }
      ordered.add(field.withPosition(ordered.size()));
    }
    FieldRules.checkConditions(ordered);
    for (FieldDefinition field : ordered) {
      if (forms.updatePosition(spaceId, eventId, formId, field.fieldId(), field.position()) != 1) {
        throw new IllegalStateException("field position was not stored");
      }
    }
    return detail(spaceId, eventId, formId);
  }

  /**
   * SYSTEM fields stay, and a generated question is turned off in the form setup instead. After a
   * submitted application the operator hides a question instead ({@code FIELD_LOCKED}). A question
   * another condition points at is a {@code CONFLICT}.
   */
  @Transactional
  public void deleteField(UUID actorId, UUID eventId, UUID formId, UUID fieldId) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    UUID spaceId = opened.location().spaceId();
    if (forms.find(spaceId, eventId, formId).isEmpty()) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    requireFormWrite(opened, actorId);
    requireDataOpen(spaceId, eventId);
    FormFieldRow field =
        forms
            .findField(spaceId, eventId, formId, fieldId)
            .orElseThrow(() -> new SceneException(ErrorCode.RESOURCE_NOT_FOUND));
    if (FieldDefinition.SYSTEM.equals(field.kind()) || field.presetKey() != null) {
      throw new SceneException(ErrorCode.CONFLICT);
    }
    if (forms.countSubmitted(spaceId, eventId, formId) > 0) {
      throw new SceneException(ErrorCode.FIELD_LOCKED);
    }
    if (FieldRules.isConditionTarget(definitions(spaceId, eventId, formId), fieldId)) {
      throw new SceneException(ErrorCode.CONFLICT);
    }
    if (forms.deleteCustom(spaceId, eventId, formId, fieldId) != 1) {
      throw new IllegalStateException("custom field was not removed");
    }
  }

  /**
   * Saves the form setup and fits the generated questions to it (DEC-070). The event needs a
   * period; its length is free, but no generated question may list more than 50 options (#1336). On
   * a locked form a change that would alter a stored condition is {@code FIELD_LOCKED} and nothing
   * is saved.
   */
  @Transactional
  public FormDetail putSetup(UUID actorId, UUID eventId, UUID formId, JsonNode body) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    UUID spaceId = opened.location().spaceId();
    if (forms.find(spaceId, eventId, formId).isEmpty()) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    requireFormWrite(opened, actorId);
    // The event row first, as every schedule write takes it: the save below fills the schedule
    // (DEC-090 §1).
    EventWriteGuard.requireDataOpen(events.getForUpdate(spaceId, eventId).lifecycleStatus());
    EventProfile profile =
        events
            .findProfile(eventId)
            .orElseThrow(() -> new SceneException(ErrorCode.RESOURCE_NOT_FOUND));
    EventDays days = profile.days();
    if (profile.startDate() == null || profile.endDate() == null || days.count() < 1) {
      throw FieldRules.invalid("eventPeriod");
    }
    saveSetup(spaceId, eventId, formId, actorId, body, days);
    return detail(spaceId, eventId, formId);
  }

  /**
   * Fits the event's form setup to a new event period in the caller's transaction (#252, DEC-092).
   * The caller holds the event row lock, has checked {@code EVENT_UPDATE}, and has refused the
   * change while the form has a submitted application, so nothing here is locked. A form without a
   * setup, or no form, is left alone. The stored choices stay and only the day table is fitted to
   * the new day count ({@link FormSetup#fitSchedule}); the questions, their date options, and the
   * schedule's meal and worship items follow as on a setup save (DEC-070 §2, DEC-090).
   */
  public void followPeriod(UUID spaceId, UUID eventId, UUID actorId, EventDays days) {
    FormRow form = forms.findByEvent(spaceId, eventId).orElse(null);
    if (form == null || form.setup() == null) {
      return;
    }
    if (forms.countSubmitted(spaceId, eventId, form.id()) > 0) {
      throw new IllegalStateException("period change reached a locked form");
    }
    JsonNode stored = json.readTree(form.setup());
    ObjectNode body = FormSetup.fitSchedule(stored, days.count());
    if (!optionsFit(spaceId, eventId, body, days)) {
      // #1336: a longer period can hold more slots than arrival and departure can list, so
      // partial attendees choose their days instead, as the setup card does for a long event.
      if (!FormSetup.askByDay(body) || !optionsFit(spaceId, eventId, body, days)) {
        throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "endDate"));
      }
    }
    saveSetup(spaceId, eventId, form.id(), actorId, body, days);
  }

  /** True when the questions {@code body} makes for {@code days} fit their option limit. */
  private boolean optionsFit(UUID spaceId, UUID eventId, JsonNode body, EventDays days) {
    String storedSetup = forms.findByEvent(spaceId, eventId).map(FormRow::setup).orElse(null);
    JsonNode stored = storedSetup == null ? null : json.readTree(storedSetup);
    FormSetup setup = parse(body, days, stored);
    return FormPreset.optionsFit(
        FormPreset.generate(
            setup, days, wording(eventId), meeting(spaceId, eventId), key -> UUID.randomUUID()));
  }

  private static FormSetup parse(JsonNode body, EventDays days, JsonNode stored) {
    FormSetup.Mode storedMode = stored == null ? null : MealSlots.mode(stored);
    FormSetup setup =
        FormSetup.parse(
            body,
            days.count(),
            storedMode == null ? FormSetup.Mode.RANGE : storedMode,
            FormSetup.partialByTime(stored),
            FormSetup.noLodging(stored),
            FormSetup.roles(stored));
    // A stored setup keeps the rules its questions were made with (#1384).
    return setup.withVersion(stored == null ? FormSetup.VERSION : FormSetup.version(stored));
  }

  /** DEC-128: the place in the generated wording follows the event type. Wording only (DEC-003). */
  private PresetWording wording(UUID eventId) {
    return PresetWording.of(events.findProfile(eventId).map(EventProfile::eventType).orElse(null));
  }

  private String meeting(UUID spaceId, UUID eventId) {
    return events.findWords(spaceId, eventId).meeting().word;
  }

  /**
   * The 또래 word may change only before the form's first submitted application (#1302): the question
   * then asks and checks something else, and stored answers were given to the old one.
   */
  public void requireCohortOpen(UUID spaceId, UUID eventId) {
    requireUnanswered(spaceId, eventId, "words.cohort");
  }

  /**
   * {@code FIELD_LOCKED} naming {@code field} once the event's form has a submitted application.
   */
  public void requireUnanswered(UUID spaceId, UUID eventId, String field) {
    FormRow form = forms.findByEvent(spaceId, eventId).orElse(null);
    if (form != null && forms.countSubmitted(spaceId, eventId, form.id()) > 0) {
      throw new SceneException(ErrorCode.FIELD_LOCKED, Map.of("field", field));
    }
  }

  /**
   * The 또래 question asks what the new word says (#1302): its label, help, placeholder and check.
   * Whether it is turned off stays. The caller checked {@link #requireCohortOpen}.
   */
  public void followCohort(UUID spaceId, UUID eventId, EventWords.Cohort cohort) {
    FormRow form = forms.findByEvent(spaceId, eventId).orElse(null);
    if (form == null) {
      return;
    }
    for (FieldDefinition field : definitions(spaceId, eventId, form.id())) {
      if (!field.isSystem() || !COHORT.equals(field.systemKey())) {
        continue;
      }
      FieldDefinition next =
          new FieldDefinition(
              field.fieldId(),
              field.kind(),
              field.systemKey(),
              cohort.label,
              field.position(),
              field.answerType(),
              true,
              cohort.description,
              FieldRules.cohortConfig(cohort),
              field.showWhen(),
              field.hidden(),
              null,
              null);
      if (forms.update(spaceId, eventId, form.id(), field.fieldId(), cohort.label, values(next))
          != 1) {
        throw new IllegalStateException("cohort field was not stored");
      }
    }
  }

  /**
   * The generated questions say the event's new 집회 or 조 word (#1302, DEC-146), in the caller's
   * transaction. Only wording moves, as on a date shift: the form may hold applications.
   */
  public void followWords(UUID spaceId, UUID eventId, UUID actorId, EventDays days) {
    FormRow form = forms.findByEvent(spaceId, eventId).orElse(null);
    if (form == null || form.setup() == null || days.isEmpty() || days.end() == null) {
      return;
    }
    JsonNode stored = json.readTree(form.setup());
    saveSetup(
        spaceId, eventId, form.id(), actorId, FormSetup.fitSchedule(stored, days.count()), days);
  }

  /**
   * Fits the form setup to a period of the same length at new dates (#916, DEC-092 Follow-up
   * 2026-12-10), in the caller's transaction. The caller holds the event and form row locks and has
   * checked {@code EVENT_UPDATE}. Unlike {@link #followPeriod} the form may hold applications: the
   * day table, the question types, their conditions and option ids stay as they are, so the DEC-068
   * lock is not touched; only the dated wording, the date and time ranges and {@code generatedFor}
   * follow the new dates. A form without a setup, or no form, is left alone.
   */
  public void followShift(UUID spaceId, UUID eventId, UUID actorId, EventDays days) {
    FormRow form = forms.findByEvent(spaceId, eventId).orElse(null);
    if (form == null || form.setup() == null) {
      return;
    }
    JsonNode stored = json.readTree(form.setup());
    if (stored.path("schedule").size() != days.count()) {
      throw new IllegalStateException("date shift changed the day count");
    }
    saveSetup(
        spaceId, eventId, form.id(), actorId, FormSetup.fitSchedule(stored, days.count()), days);
  }

  private void saveSetup(
      UUID spaceId, UUID eventId, UUID formId, UUID actorId, JsonNode body, EventDays days) {
    String storedSetup = forms.find(spaceId, eventId, formId).map(FormRow::setup).orElse(null);
    JsonNode stored = storedSetup == null ? null : json.readTree(storedSetup);
    FormSetup.Mode storedMode = stored == null ? null : MealSlots.mode(stored);
    FormSetup setup = parse(body, days, stored);
    boolean locked = forms.countSubmitted(spaceId, eventId, formId) > 0;
    if (!locked && FormSetup.version(body) == FormSetup.VERSION) {
      // A form replaced by an example before applications takes the current rules (#1384).
      setup = setup.withVersion(FormSetup.VERSION);
    }
    if (locked && storedMode != null && storedMode != setup.mode()) {
      // DEC-074: stored answers were given under one mode, so the mode stays once one arrives.
      throw new SceneException(ErrorCode.FIELD_LOCKED);
    }
    List<FieldDefinition> current = definitions(spaceId, eventId, formId);
    Map<String, UUID> ids = new HashMap<>();
    for (FieldDefinition field : current) {
      if (field.isPreset()) {
        ids.put(field.presetKey(), field.fieldId());
      }
    }
    Function<String, UUID> idOf = key -> ids.computeIfAbsent(key, missing -> UUID.randomUUID());
    String eventType = events.findProfile(eventId).map(EventProfile::eventType).orElse(null);
    EventWords words = events.findWords(spaceId, eventId);
    List<FormPreset.Question> questions =
        FormPreset.generate(
            setup,
            days,
            PresetWording.of(eventType),
            words.meeting().word,
            ConsentWording.of(eventType, setup, features.find(spaceId, eventId), words.group()),
            idOf);
    if (!FormPreset.optionsFit(questions)) {
      // #1336: more slots, days or worship days than one question lists.
      throw FieldRules.invalid("slots");
    }
    FormSetupPlan plan = FormSetupPlan.of(current, questions, locked, idOf, setup.version());
    if (plan.fields().size() > FieldRules.FIELDS_MAX) {
      throw FieldRules.invalid("fields");
    }
    for (UUID removed : plan.removed()) {
      if (forms.deleteCustom(spaceId, eventId, formId, removed) != 1) {
        throw new IllegalStateException("generated field was not removed");
      }
    }
    for (FieldDefinition field : plan.fields()) {
      UUID id = field.fieldId();
      if (plan.added().contains(id)) {
        if (forms.savePreset(
                id,
                spaceId,
                eventId,
                formId,
                field.label(),
                field.position(),
                values(field),
                field.presetKey(),
                json.writeValueAsString(field.presetState()))
            != 1) {
          throw new IllegalStateException("generated field was not stored");
        }
        continue;
      }
      if (plan.rescoped().contains(id)
          && forms.update(spaceId, eventId, formId, id, field.label(), values(field)) != 1) {
        throw new IllegalStateException("rescoped field was not updated");
      }
      if (field.isPreset()
          && (forms.update(spaceId, eventId, formId, id, field.label(), values(field)) != 1
              || forms.updatePresetState(
                      spaceId, eventId, formId, id, json.writeValueAsString(field.presetState()))
                  != 1)) {
        throw new IllegalStateException("generated field was not updated");
      }
      if (forms.updatePosition(spaceId, eventId, formId, id, field.position()) != 1) {
        throw new IllegalStateException("field position was not stored");
      }
    }
    if (forms.updateSetup(spaceId, eventId, formId, json.writeValueAsString(setup.toJson(days)))
        != 1) {
      throw new IllegalStateException("form setup was not stored");
    }
    // DEC-090 §1: the schedule working copy gets an item for every new meal and worship slot.
    slotFill.afterSetupSaved(spaceId, eventId, actorId);
  }

  /**
   * Saves or clears the start notice (#1374): the same rules as the completion notice below. Only
   * the apply page shows it, so the participant home is not told.
   */
  @Transactional
  public FormDetail putStartNotice(UUID actorId, UUID eventId, UUID formId, JsonNode body) {
    UUID spaceId = openForNotice(actorId, eventId, formId);
    String notice = FormNotice.parse(body, FormNotice.START);
    if (forms.updateStartNotice(spaceId, eventId, formId, notice) != 1) {
      throw new IllegalStateException("start notice was not stored");
    }
    return detail(spaceId, eventId, formId);
  }

  /**
   * Saves or clears the completion notice (#406, DEC-070 follow-up). {@code FORM_WRITE}. Submitted
   * applications do not lock it, It is closed once the event is ENDED or ARCHIVED (#802).
   */
  @Transactional
  public FormDetail putCompletionNotice(UUID actorId, UUID eventId, UUID formId, JsonNode body) {
    UUID spaceId = openForNotice(actorId, eventId, formId);
    String notice = FormNotice.parse(body, FormNotice.COMPLETION);
    if (forms.updateCompletionNotice(spaceId, eventId, formId, notice) != 1) {
      throw new IllegalStateException("completion notice was not stored");
    }
    // DEC-080 §4: the participant home shows the current notice.
    feedVersions.bump(spaceId, eventId, FeedArea.HOME);
    return detail(spaceId, eventId, formId);
  }

  private UUID openForNotice(UUID actorId, UUID eventId, UUID formId) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    UUID spaceId = opened.location().spaceId();
    if (forms.find(spaceId, eventId, formId).isEmpty()) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    requireFormWrite(opened, actorId);
    requireDataOpen(spaceId, eventId);
    return spaceId;
  }

  private void saveSystem(
      UUID spaceId,
      UUID eventId,
      UUID formId,
      String systemKey,
      String label,
      String description,
      int position) {
    saveSystem(
        spaceId,
        eventId,
        formId,
        systemKey,
        label,
        description,
        FieldRules.systemConfig(systemKey),
        position);
  }

  private void saveSystem(
      UUID spaceId,
      UUID eventId,
      UUID formId,
      String systemKey,
      String label,
      String description,
      ObjectNode config,
      int position) {
    FieldValues values =
        new FieldValues(
            AnswerType.SHORT_TEXT.name(),
            true,
            description,
            json.writeValueAsString(config),
            null,
            false);
    if (forms.saveField(
            UUID.randomUUID(),
            spaceId,
            eventId,
            formId,
            FieldDefinition.SYSTEM,
            systemKey,
            label,
            position,
            values)
        != 1) {
      throw new IllegalStateException("system field was not stored");
    }
  }

  private void saveCustom(UUID spaceId, UUID eventId, UUID formId, String label, int position) {
    FieldValues values =
        new FieldValues(
            AnswerType.SHORT_TEXT.name(),
            false,
            null,
            json.writeValueAsString(FieldRules.config(AnswerType.SHORT_TEXT, null, null)),
            null,
            false);
    if (forms.saveField(
            UUID.randomUUID(),
            spaceId,
            eventId,
            formId,
            FieldDefinition.CUSTOM,
            null,
            label,
            position,
            values)
        != 1) {
      throw new IllegalStateException("custom field was not stored");
    }
  }

  private List<FieldDefinition> definitions(UUID spaceId, UUID eventId, UUID formId) {
    List<FieldDefinition> fields = new ArrayList<>();
    for (FormFieldRow row : forms.findFields(spaceId, eventId, formId)) {
      fields.add(FieldDefinition.from(row, json));
    }
    return fields;
  }

  private FieldValues values(FieldDefinition field) {
    return new FieldValues(
        field.answerType().name(),
        field.required(),
        field.description(),
        json.writeValueAsString(field.config()),
        field.showWhen() == null ? null : json.writeValueAsString(field.showWhen()),
        field.hidden());
  }

  private static FieldDefinition find(List<FieldDefinition> fields, UUID fieldId) {
    for (FieldDefinition field : fields) {
      if (field.fieldId().equals(fieldId)) {
        return field;
      }
    }
    throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
  }

  private static void allowKeys(JsonNode body, Set<String> keys) {
    for (String key : body.propertyNames()) {
      if (!keys.contains(key)) {
        throw FieldRules.invalid(key);
      }
    }
  }

  private FormDetail detail(UUID spaceId, UUID eventId, UUID formId) {
    FormRow form =
        forms
            .find(spaceId, eventId, formId)
            .orElseThrow(() -> new IllegalStateException("form disappeared after it was written"));
    List<FormFieldView> fields = new ArrayList<>();
    for (FieldDefinition field : definitions(spaceId, eventId, formId)) {
      fields.add(field.view());
    }
    EventLocation event = events.findLocation(eventId).orElse(null);
    ZoneId zone = event == null ? EventZone.DEFAULT : event.zone();
    return new FormDetail(
        form.id(),
        form.acceptingApplications(),
        form.acceptingEdits(),
        RegistrationWindow.wire(form.opensAt(), zone),
        RegistrationWindow.wire(form.closesAt(), zone),
        registration(form, event),
        fields,
        forms.countSubmitted(spaceId, eventId, formId) > 0,
        form.setup() == null ? null : json.readTree(form.setup()),
        form.startNotice(),
        form.completionNotice());
  }

  /** Closed when the event is ended, archived or past its end date (DEC-109). */
  private RegistrationWindow.State registration(FormRow form, EventLocation event) {
    Instant now = clock.instant();
    return event == null
        ? RegistrationWindow.state(form, now)
        : RegistrationWindow.state(form, event, now);
  }

  /**
   * Effective {@code EVENT_READ}, or an active space owner or admin. This does not insert an
   * operator row.
   */
  private boolean mayRead(EventAccessGate.Opened opened, UUID actorId) {
    if (allows(opened, actorId, Permission.EVENT_READ)) {
      return true;
    }
    return opened.membership().seesEveryEvent();
  }

  /** Questions and setup are event data: closed once the event is ENDED or ARCHIVED (#802). */
  private void requireDataOpen(UUID spaceId, UUID eventId) {
    EventWriteGuard.requireDataOpen(events.getForUpdate(spaceId, eventId).lifecycleStatus());
  }

  private void requireFormWrite(EventAccessGate.Opened opened, UUID actorId) {
    if (!allows(opened, actorId, Permission.FORM_WRITE)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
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

  /** Empty body is allowed. The only field is an optional {@code customLabel}. */
  private static String parseCustomLabel(JsonNode body) {
    if (body == null || body.isNull()) {
      return null;
    }
    if (!body.isObject()) {
      throw field("customLabel");
    }
    for (String key : body.propertyNames()) {
      if (!"customLabel".equals(key)) {
        throw field(key);
      }
    }
    JsonNode label = body.get("customLabel");
    if (label == null || label.isNull()) {
      return null;
    }
    if (!label.isString()) {
      throw field("customLabel");
    }
    String trimmed = label.asString().strip();
    if (trimmed.isEmpty() || trimmed.length() > LABEL_MAX) {
      throw field("customLabel");
    }
    return trimmed;
  }

  /**
   * The body has {@code acceptingApplications}, {@code acceptingEdits} (DEC-078 §6), or both. A
   * missing key is left as it is.
   */
  private static Boolean parseSwitch(JsonNode body, String name) {
    if (body == null || !body.isObject()) {
      throw field("acceptingApplications");
    }
    for (String key : body.propertyNames()) {
      if (!"acceptingApplications".equals(key) && !"acceptingEdits".equals(key)) {
        throw field(key);
      }
    }
    JsonNode value = body.get(name);
    if (value == null) {
      return null;
    }
    if (!value.isBoolean()) {
      throw field(name);
    }
    return value.booleanValue();
  }

  private static SceneException field(String name) {
    return new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", name));
  }

  private static RuntimeException constraint(DataIntegrityViolationException exception) {
    String message = exception.getMostSpecificCause().getMessage();
    if (message != null && message.contains("forms_one_per_event")) {
      return new SceneException(ErrorCode.CONFLICT);
    }
    return exception;
  }
}
