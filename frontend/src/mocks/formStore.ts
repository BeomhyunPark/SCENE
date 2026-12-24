import {
  pinnedConsents,
  conditionClauses,
  DEFAULT_COLUMNS,
  setupColumns,
  type SetupColumn,
  type AnswerType,
  type Condition,
  type FieldConfig,
  type FieldOption,
  type FormDetail,
  type FormField,
  type FormListItem,
  type Registration,
  type FormSetup,
  type ShowWhen,
} from "../api/forms";
import { enabledFeatures } from "../api/eventFeatures";
import { featuresOf } from "./handlers/events";
import type { LifecycleResult } from "../api/lifecycle";
import { cohortQuestion, eventWords, parseWordKeys } from "../api/eventWords";
import { PRESET_ORDER, consentWording, eventDays, generatePreset, type PresetQuestion } from "./formPreset";
import { eventById, eventZoneOf, setLifecycle, spacesFor } from "./operatorStore";
import { isoOffset, offsetMinutes } from "../components/eventTimeZone";
import { permissionsFor } from "./taskStore";
import { fitSchedule } from "../components/formBuilder/fitSchedule";
import { presetWording } from "../components/formBuilder/presetWording";

const LABEL_MAX = 200;

/** The wording the setup generated last time. Text that still equals it follows a new setup. */
type PresetDefaults = {
  label: string;
  description: string | null;
  required: boolean;
  placeholder: string | null;
  options: Record<string, string>;
};

type StoredField = FormField & { presetDefaults?: PresetDefaults };

type StoredForm = {
  eventId: string;
  formId: string;
  acceptingApplications: boolean;
  acceptingEdits: boolean;
  /** Registration period (DEC-095), as `+09:00` times or null. */
  opensAt: string | null;
  closesAt: string | null;
  fields: StoredField[];
  /** Submitted applications. One or more locks type changes (DEC-068). */
  submitted: number;
  setup: FormSetup | null;
  startNotice: string | null;
  completionNotice: string | null;
};

const FIELD_KEYS = ["label", "answerType", "required", "description", "config", "showWhen", "hidden"];
const ANSWER_TYPES: AnswerType[] = [
  "SHORT_TEXT",
  "LONG_TEXT",
  "SINGLE_CHOICE",
  "MULTI_CHOICE",
  "DROPDOWN",
  "DATE",
  "DATE_RANGE",
  "NUMBER",
  "YES_NO",
];
const CHOICE_TYPES: AnswerType[] = ["SINGLE_CHOICE", "MULTI_CHOICE", "DROPDOWN"];

export type FormFailure = {
  status: number;
  code: string;
  errors?: { field: string }[];
  lifecycleVersion?: number;
  currentStatus?: string;
  warnings?: { openTasks: number };
  opensAt?: string;
  reason?: string;
  command?: string;
  startDate?: string;
  endDate?: string;
};

/** Applications open in DRAFT and ACTIVE alike (DEC-111 §2). */
function notEnded(status: string | undefined): boolean {
  return status === "DRAFT" || status === "ACTIVE";
}

/** Today in the event zone (DEC-131, Seoul by default), `YYYY-MM-DD`. */
function seoulToday(now: Date = new Date(), timeZone = "Asia/Seoul"): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** Like EventLifecycleService (DEC-111 §3): 행사 운영 시작 is open from the first event day through the last. */
function eventDayBlock(
  startDate: string | null | undefined,
  endDate: string | null | undefined,
  timeZone: string,
): FormFailure | null {
  const base = { status: 409, code: "INVALID_STATE_TRANSITION", currentStatus: "DRAFT", command: "ACTIVATE" };
  if (!startDate) return { ...base, reason: "NO_START_DATE" };
  const today = seoulToday(new Date(), timeZone);
  if (today < startDate) return { ...base, reason: "BEFORE_START_DATE", startDate };
  if (endDate && today > endDate) return { ...base, reason: "AFTER_END_DATE", endDate };
  return null;
}

let forms: StoredForm[] = [];

export function resetFormStore(): void {
  forms = [];
}

/** The form taking applications, read without an operator (EntryService.resolve, #555). */
export function acceptingFormId(eventId: string): string | null {
  return forms.find((form) => form.eventId === eventId && form.acceptingApplications)?.formId ?? null;
}

export function listForms(eventId: string, actorId: string): FormListItem[] | FormFailure {
  const gate = requireRead(eventId, actorId);
  if (gate) return gate;
  return forms
    .filter((form) => form.eventId === eventId)
    .map((form) => ({
      formId: form.formId,
      acceptingApplications: form.acceptingApplications,
      acceptingEdits: form.acceptingEdits,
      opensAt: form.opensAt,
      closesAt: form.closesAt,
      registration: registrationOf(form),
    }));
}

export function createForm(eventId: string, actorId: string, body: unknown): FormDetail | FormFailure {
  const gate = requireWrite(eventId, actorId);
  if (gate) return gate;
  const customLabel = readCustomLabel(body);
  if (isFormFailure(customLabel)) return customLabel;
  if (forms.some((form) => form.eventId === eventId)) return { status: 409, code: "CONFLICT" };
  const form: StoredForm = {
    eventId,
    formId: crypto.randomUUID(),
    acceptingApplications: false,
    acceptingEdits: true,
    opensAt: null,
    closesAt: null,
    fields: [systemField("NAME", "이름", 0), systemField("PHONE", "전화", 1), cohortField(eventId)],
    submitted: 0,
    setup: null,
    startNotice: null,
    completionNotice: null,
  };
  if (typeof customLabel === "string") {
    form.fields.push(customField(customLabel, 3, "SHORT_TEXT", defaultConfig("SHORT_TEXT"), false, null, null, false));
  }
  forms.push(form);
  return toDetail(form);
}

export function publicForm(eventId: string, formId: string): FormDetail | FormFailure {
  const found = forms.find((form) => form.eventId === eventId && form.formId === formId);
  if (!found) return { status: 404, code: "FORM_NOT_FOUND" };
  const registration = registrationOf(found);
  if (registration === "SCHEDULED" && found.opensAt) return { status: 409, code: "FORM_CLOSED", opensAt: found.opensAt };
  if (registration !== "OPEN") return { status: 409, code: "FORM_CLOSED" };
  const detail = toDetail(found);
  const fields = detail.fields
    .filter((field) => !field.hidden)
    .map((field) =>
      field.config.options
        ? { ...field, config: { ...field.config, options: field.config.options.filter((option) => !option.hidden) } }
        : field,
    );
  return { ...detail, fields };
}

/** Stored fields of a form whether or not it is accepting. Empty when the form is gone. */
export function formFields(eventId: string, formId: string): FormDetail["fields"] {
  const found = forms.find((form) => form.eventId === eventId && form.formId === formId);
  return found ? toDetail(found).fields : [];
}

/** The event's form with its stored setup, for the summary mock. Null when the event has no form. */
export function eventFormDetail(eventId: string): FormDetail | null {
  const found = forms.find((form) => form.eventId === eventId);
  return found ? toDetail(found) : null;
}

/** The event's form id, accepting or not (#308 table without applications). */
export function eventFormId(eventId: string): string | undefined {
  return forms.find((form) => form.eventId === eventId)?.formId;
}

/** Same read gate as the form read: EVENT_READ, or an active space OWNER or ADMIN. */
export function requireEventRead(eventId: string, actorId: string): FormFailure | null {
  return requireRead(eventId, actorId);
}

export function readForm(eventId: string, formId: string, actorId: string): FormDetail | FormFailure {
  const found = forms.find((form) => form.eventId === eventId && form.formId === formId);
  if (!found) return { status: 404, code: "RESOURCE_NOT_FOUND" };
  const gate = requireRead(eventId, actorId);
  if (gate) return gate;
  return toDetail(found);
}

/** #907: opening applications needs both event dates, unless the form is open already (it is not closed by this rule). */
function needsPeriod(form: StoredForm, event: { startDate: string | null; endDate: string | null } | undefined): boolean {
  if (registrationOf(form) === "OPEN") return false;
  return !event?.startDate || !event.endDate;
}

function periodRequired(): FormFailure {
  return { status: 409, code: "CONFLICT", reason: "EVENT_PERIOD_REQUIRED" };
}

export function setAccepting(
  eventId: string,
  formId: string,
  actorId: string,
  body: unknown,
): FormDetail | FormFailure {
  const found = forms.find((form) => form.eventId === eventId && form.formId === formId);
  if (!found) return { status: 404, code: "RESOURCE_NOT_FOUND" };
  const gate = requireWrite(eventId, actorId);
  if (gate) return gate;
  if (isRecord(body) && ("opensAt" in body || "closesAt" in body)) return savePeriod(found, body);
  const accepting = readAccepting(body);
  if (isFormFailure(accepting)) return accepting;
  const event = eventById(eventId);
  const opening = accepting.acceptingApplications === true || accepting.acceptingEdits === true;
  if (opening && !notEnded(event?.lifecycleStatus)) return { status: 409, code: "INVALID_STATE_TRANSITION" };
  if (accepting.acceptingApplications === true && needsPeriod(found, event)) return periodRequired();
  if (accepting.acceptingApplications !== undefined) found.acceptingApplications = accepting.acceptingApplications;
  if (accepting.acceptingEdits !== undefined) found.acceptingEdits = accepting.acceptingEdits;
  if (accepting.acceptingApplications === true) {
    // 신청 열기 opens now (DEC-095 §3): drop an opening time still ahead and a closing time passed.
    const now = Date.now();
    if (found.opensAt && Date.parse(found.opensAt) > now) found.opensAt = null;
    if (found.closesAt && Date.parse(found.closesAt) <= now) found.closesAt = null;
  } else if (accepting.acceptingApplications === false) {
    // 신청 닫기·예약 취소 (#698): drop an opening time still ahead; the closing time stays.
    if (found.opensAt && Date.parse(found.opensAt) > Date.now()) found.opensAt = null;
  }
  return toDetail(found);
}

/** Same rule as the server's `RegistrationWindow` (DEC-095): the switch wins, the period narrows it. */
export function registrationOf(form: Pick<StoredForm, "acceptingApplications" | "opensAt" | "closesAt">): Registration {
  if (!form.acceptingApplications) return "CLOSED";
  const now = Date.now();
  if (form.closesAt && now >= Date.parse(form.closesAt)) return "CLOSED";
  if (form.opensAt && now < Date.parse(form.opensAt)) return "SCHEDULED";
  return "OPEN";
}

/** Test and demo hook: put a period in place as if time had passed. */
export function setStoredPeriod(eventId: string, formId: string, opensAt: string | null, closesAt: string | null): void {
  const found = forms.find((form) => form.eventId === eventId && form.formId === formId);
  if (!found) return;
  found.opensAt = opensAt;
  found.closesAt = closesAt;
}

function readTime(value: unknown): string | null | undefined {
  if (value === null) return null;
  if (typeof value !== "string") return undefined;
  const time = Date.parse(value);
  if (Number.isNaN(time) || !/[+-]\d{2}:\d{2}$|Z$/.test(value)) return undefined;
  return new Date(Math.floor(time / 60_000) * 60_000).toISOString().replace(/\.\d{3}Z$/, "Z");
}

/** The time with the event zone's offset, as the server writes it (DEC-131; `+09:00` in Seoul). */
function seoul(iso: string | null, timeZone = "Asia/Seoul"): string | null {
  if (!iso) return null;
  const at = Date.parse(iso);
  const offset = offsetMinutes(timeZone, at);
  const shifted = new Date(at + offset * 60_000).toISOString();
  return `${shifted.slice(0, 19)}${isoOffset(offset)}`;
}

/** Period save (DEC-095): both keys, no switches. A time turns the switch on; two nulls keep the state. */
function savePeriod(found: StoredForm, body: Record<string, unknown>): FormDetail | FormFailure {
  for (const key of Object.keys(body)) {
    if (key !== "opensAt" && key !== "closesAt") return { status: 400, code: "VALIDATION_FAILED", errors: [{ field: key }] };
  }
  if (!("opensAt" in body)) return { status: 400, code: "VALIDATION_FAILED", errors: [{ field: "opensAt" }] };
  if (!("closesAt" in body)) return { status: 400, code: "VALIDATION_FAILED", errors: [{ field: "closesAt" }] };
  const opensAt = readTime(body.opensAt);
  if (opensAt === undefined) return { status: 400, code: "VALIDATION_FAILED", errors: [{ field: "opensAt" }] };
  const closesAt = readTime(body.closesAt);
  if (closesAt === undefined) return { status: 400, code: "VALIDATION_FAILED", errors: [{ field: "closesAt" }] };
  if (closesAt && (Date.parse(closesAt) <= Date.now() || (opensAt && Date.parse(opensAt) >= Date.parse(closesAt)))) {
    return { status: 400, code: "VALIDATION_FAILED", errors: [{ field: "closesAt" }] };
  }
  if (opensAt === null && closesAt === null) {
    found.acceptingApplications = registrationOf(found) === "OPEN";
  } else {
    const event = eventById(found.eventId);
    if (!notEnded(event?.lifecycleStatus)) return { status: 409, code: "INVALID_STATE_TRANSITION" };
    if (needsPeriod(found, event)) return periodRequired();
    found.acceptingApplications = true;
  }
  found.opensAt = seoul(opensAt, eventZoneOf(found.eventId));
  found.closesAt = seoul(closesAt, eventZoneOf(found.eventId));
  return toDetail(found);
}

export function addField(eventId: string, formId: string, actorId: string, body: unknown): FormDetail | FormFailure {
  const found = forms.find((form) => form.eventId === eventId && form.formId === formId);
  if (!found) return { status: 404, code: "RESOURCE_NOT_FOUND" };
  const gate = requireWrite(eventId, actorId);
  if (gate) return gate;
  if (!isRecord(body)) return invalid("label");
  const extra = Object.keys(body).find((key) => !FIELD_KEYS.includes(key));
  if (extra) return invalid(extra);
  const label = readLabel({ label: body.label });
  if (isFormFailure(label)) return label;
  const type = body.answerType === undefined ? "SHORT_TEXT" : readType(body.answerType);
  if (!type) return invalid("answerType");
  const config = readConfig(type, body.config, null);
  if (isFormFailure(config)) return config;
  const position = found.fields.reduce((max, field) => Math.max(max, field.position), -1) + 1;
  const next = customField(
    label,
    position,
    type,
    config,
    body.required === true,
    typeof body.description === "string" && body.description.trim() ? body.description.trim() : null,
    readShowWhen(body.showWhen),
    body.hidden === true,
  );
  const conditions = checkConditions([...found.fields, next]);
  if (conditions) return conditions;
  found.fields.push(next);
  return toDetail(found);
}

export function updateField(
  eventId: string,
  formId: string,
  fieldId: string,
  actorId: string,
  body: unknown,
): FormDetail | FormFailure {
  const found = forms.find((form) => form.eventId === eventId && form.formId === formId);
  const field = found?.fields.find((item) => item.fieldId === fieldId);
  if (!found || !field) return { status: 404, code: "RESOURCE_NOT_FOUND" };
  const gate = requireWrite(eventId, actorId);
  if (gate) return gate;
  if (!isRecord(body) || Object.keys(body).length === 0) return invalid("label");
  const allowed = field.kind === "SYSTEM" ? ["label", "description", "config", "hidden"] : FIELD_KEYS;
  const extra = Object.keys(body).find((key) => !allowed.includes(key));
  if (extra) return invalid(extra);
  const label = "label" in body ? readLabel({ label: body.label }) : field.label;
  if (isFormFailure(label)) return label;
  if (field.kind === "SYSTEM") {
    // Wording only; 또래 may also be turned off (DEC-070).
    if (body.hidden === true && field.systemKey !== "COHORT") return { status: 409, code: "CONFLICT" };
    let placeholder = field.config.placeholder ?? null;
    if ("config" in body) {
      if (!isRecord(body.config) || Object.keys(body.config).some((key) => key !== "placeholder")) return invalid("config");
      placeholder = cleanText(body.config.placeholder);
    }
    const next: StoredField = {
      ...field,
      label,
      description: "description" in body ? cleanText(body.description) : field.description,
      config: { ...field.config, placeholder },
      hidden: "hidden" in body ? body.hidden === true : field.hidden,
    };
    found.fields = found.fields.map((item) => (item.fieldId === fieldId ? next : item));
    return toDetail(found);
  }
  const locked = found.submitted > 0;
  const type = "answerType" in body ? readType(body.answerType) : field.answerType;
  if (!type) return invalid("answerType");
  if (field.presetKey && type !== field.answerType) return { status: 409, code: "CONFLICT" };
  if (locked && type !== field.answerType) return { status: 409, code: "FIELD_LOCKED" };
  let config = field.config;
  if ("config" in body || type !== field.answerType) {
    const next = readConfig(type, body.config, field);
    if (isFormFailure(next)) return next;
    const kept = new Set((next.options ?? []).map((option) => option.optionId));
    const before = new Map((field.config.options ?? []).map((option) => [option.optionId, option.showWhen]));
    const removes = [...before.keys()].some((id) => !kept.has(id));
    const endsBefore = new Set((field.config.options ?? []).filter((option) => option.end).map((option) => option.optionId));
    const changes =
      (next.options ?? []).some(
        (option) => before.has(option.optionId) && !sameCondition(before.get(option.optionId) ?? null, option.showWhen),
      ) ||
      (next.options ?? []).filter((option) => option.end).map((option) => option.optionId).sort().join() !== [...endsBefore].sort().join();
    if (locked && (removes || changes)) return { status: 409, code: "FIELD_LOCKED" };
    config = next;
  }
  const showWhen = "showWhen" in body ? readShowWhen(body.showWhen) : field.showWhen;
  if (locked && !sameCondition(showWhen, field.showWhen)) return { status: 409, code: "FIELD_LOCKED" };
  const next: StoredField = {
    ...field,
    label,
    answerType: type,
    config,
    showWhen,
    required: "required" in body ? body.required === true : field.required,
    description:
      "description" in body
        ? typeof body.description === "string" && body.description.trim()
          ? body.description.trim()
          : null
        : field.description,
    hidden: "hidden" in body ? body.hidden === true : field.hidden,
  };
  if (
    field.presetKey &&
    (!sameCondition(showWhen, field.showWhen) ||
      structureOf(config) !== structureOf(field.config) ||
      (!next.hidden && field.presetActive === false))
  ) {
    // The form setup owns a generated question's structure and whether it is on (DEC-070).
    return { status: 409, code: "CONFLICT" };
  }
  const all = found.fields.map((item) => (item.fieldId === fieldId ? next : item));
  const conditions = checkConditions(all);
  if (conditions) return conditions;
  found.fields = all;
  return toDetail(found);
}

/**
 * Mock of PUT /setup (DEC-070): generated questions are added, hidden, or removed to match, and
 * operator wording stays. Looser than the server: it does not check locked condition changes.
 */
export function applySetup(eventId: string, formId: string, actorId: string, body: unknown): FormDetail | FormFailure {
  const found = forms.find((form) => form.eventId === eventId && form.formId === formId);
  if (!found) return { status: 404, code: "RESOURCE_NOT_FOUND" };
  const gate = requireWrite(eventId, actorId);
  if (gate) return gate;
  return saveSetup(found, eventId, body);
}

/**
 * Mock of the period change's setup follow (DEC-092): the stored setup is saved again for the
 * event's new period, with the day table fitted. The caller checked EVENT_UPDATE and the lock.
 */
export function followEventPeriod(eventId: string): void {
  const found = forms.find((form) => form.eventId === eventId);
  const event = eventById(eventId);
  if (!found?.setup || !event?.startDate || !event.endDate) return;
  const stored: Partial<FormSetup> = { ...found.setup };
  delete stored.generatedFor;
  const body = {
    ...stored,
    schedule: fitSchedule(found.setup.schedule, eventDays(event.startDate, event.endDate), "STAY", setupColumns(found.setup)),
  };
  const saved = saveSetup(found, eventId, body);
  // #1336: a period with more slots than arrival and departure list asks partial attendees their days.
  if (isFormFailure(saved) && body.attendance?.partial && body.attendance.mode !== "DAYS") {
    saveSetup(found, eventId, { ...body, attendance: { ...body.attendance, mode: "DAYS", worshipOnly: false } });
  }
}

/** Whether the event's form has an application, which locks its period (DEC-068, DEC-092). */
export function eventPeriodLocked(eventId: string): boolean {
  // #907: the first period of an event with no dates and no setup is stored whatever the form has.
  const event = eventById(eventId);
  if (event && !event.startDate && !event.endDate && !eventHasSetup(eventId)) return false;
  return forms.some((form) => form.eventId === eventId && form.submitted > 0);
}

/** Whether the event's form has a setup. */
export function eventHasSetup(eventId: string): boolean {
  return forms.some((form) => form.eventId === eventId && form.setup !== null);
}

function saveSetup(found: StoredForm, eventId: string, body: unknown): FormDetail | FormFailure {
  const event = eventById(eventId);
  if (!event?.startDate || !event.endDate) return invalid("eventPeriod");
  const setup = readSetup(body, eventDays(event.startDate, event.endDate));
  if (isFormFailure(setup)) return setup;
  const locked = found.submitted > 0;
  // DEC-074: no mode keeps the stored one (SLOTS before DEC-074), a first save is RANGE, and a
  // form with applications refuses another mode.
  const stored = found.setup ? (found.setup.attendance.mode ?? "SLOTS") : null;
  const mode = setup.attendance.mode ?? stored ?? "RANGE";
  if (locked && stored !== null && mode !== stored) return { status: 409, code: "FIELD_LOCKED" };
  // DEC-074 Follow-up: noLodging keeps the stored value when missing, false on a first save.
  const noLodging = setup.attendance.noLodging ?? found.setup?.attendance.noLodging ?? false;
  setup.attendance = { ...setup.attendance, mode, noLodging };
  // #324: partialByTime keeps the stored value when missing, false on a first save. The vehicle
  // conditions follow it, so a form with applications refuses changes that move them.
  const byTime = setup.transport.partialByTime ?? found.setup?.transport.partialByTime ?? false;
  setup.transport = { ...setup.transport, partialByTime: byTime };
  // #1303: roles keeps the stored value when missing, false on a first save.
  setup.roles = setup.roles ?? found.setup?.roles ?? false;
  // #1384: a stored setup keeps the rules its questions were made with.
  const version = found.setup && !(setup.version === 2 && !locked) ? (found.setup.version ?? 1) : 2;
  if (version > 1) setup.version = version;
  else delete setup.version;
  if (locked && found.setup) {
    const before = found.setup;
    const wasByTime = before.transport.partialByTime ?? false;
    if (byTime !== wasByTime) return { status: 409, code: "FIELD_LOCKED" };
    if (byTime && before.attendance.partial !== setup.attendance.partial) return { status: 409, code: "FIELD_LOCKED" };
    if (byTime && slotEnds(before) !== slotEnds(setup)) return { status: 409, code: "FIELD_LOCKED" };
  }
  const ids = new Map(found.fields.filter((field) => field.presetKey).map((field) => [field.presetKey!, field.fieldId]));
  const idOf = (key: string) => {
    if (!ids.has(key)) ids.set(key, crypto.randomUUID());
    return ids.get(key)!;
  };
  const words = eventWords(event.words);
  const ideal = generatePreset(
    setup,
    event.startDate,
    event.endDate,
    idOf,
    presetWording(event.eventType),
    words.meeting,
    consentWording(event.eventType, setup, enabledFeatures({ features: featuresOf(eventId) }), words.group),
  );
  // #1336: no generated question lists more than 50 options; the period itself has no day limit.
  if (ideal.some((question) => ((question.config as { options?: unknown[] }).options?.length ?? 0) > 50)) return invalid("slots");
  const wanted = new Map(ideal.map((question) => [question.key, question]));
  // #1303: 구분 turned off asks everyone the questions that were for 참가자; locked, it stays on.
  const roleId = ids.get("ROLE");
  const onRole = (field: StoredField) =>
    roleId !== undefined && field.showWhen !== null && conditionClauses(field.showWhen).some((clause) => clause.fieldId === roleId);
  if (!wanted.has("ROLE") && found.fields.some((field) => !field.presetKey && onRole(field)) && locked) {
    return { status: 409, code: "FIELD_LOCKED" };
  }
  const kept: StoredField[] = [];
  for (const field of [...found.fields].sort((left, right) => left.position - right.position)) {
    if (!field.presetKey) {
      if (!wanted.has("ROLE") && onRole(field)) {
        const rest = conditionClauses(field.showWhen!).filter((clause) => clause.fieldId !== roleId);
        const list = "allOf" in field.showWhen! ? { allOf: rest } : { anyOf: rest };
        kept.push({ ...field, showWhen: rest.length === 0 ? null : rest.length === 1 ? rest[0] : list });
      } else {
        kept.push(field);
      }
      continue;
    }
    const question = wanted.get(field.presetKey);
    if (question && locked && (field.presetKey === "MIDDLE_GROUP" || field.presetKey === "CELL")) {
      // DEC-070 Follow-up 2026-11-17: free answer ↔ list is locked; the cell condition only widens.
      if (field.answerType !== question.answerType) return { status: 409, code: "FIELD_LOCKED" };
      const was = field.showWhen && "optionIds" in field.showWhen ? field.showWhen : null;
      const now = question.showWhen && "optionIds" in question.showWhen ? question.showWhen : null;
      if ((field.showWhen === null) !== (question.showWhen === null)) return { status: 409, code: "FIELD_LOCKED" };
      if (was && now) question.showWhen = { ...now, optionIds: [...new Set([...was.optionIds, ...now.optionIds])] };
    }
    if (question) kept.push(mergePreset(field, question, locked));
    else if (locked || !untouched(field)) kept.push({ ...field, hidden: true, presetActive: false });
  }
  for (const question of ideal) {
    if (kept.some((field) => field.presetKey === question.key)) continue;
    const rank = PRESET_ORDER.indexOf(question.key);
    const lastSystem = kept.reduce((last, field, index) => (field.kind === "SYSTEM" ? index : last), -1);
    const presetBefore = kept.reduce(
      (last, field, index) => (field.presetKey && PRESET_ORDER.indexOf(field.presetKey) < rank ? index : last),
      -1,
    );
    kept.splice((presetBefore >= 0 ? presetBefore : lastSystem) + 1, 0, {
      fieldId: idOf(question.key),
      kind: "CUSTOM",
      systemKey: null,
      label: question.label,
      position: 0,
      answerType: question.answerType,
      required: question.required,
      description: question.description,
      config: question.config,
      showWhen: question.showWhen,
      hidden: false,
      presetKey: question.key,
      presetActive: true,
      presetDefaults: defaultsOf(question),
    });
  }
  if (version > 1 && wanted.has("ROLE") && !locked) {
    // #1384: 또래 is asked of 참가자 only, so 구분 leads the form.
    const role = idOf("ROLE");
    const cohort = kept.findIndex((field) => field.systemKey === "COHORT");
    if (cohort >= 0) kept[cohort] = { ...kept[cohort], showWhen: { fieldId: role, optionIds: ["opt_participant"] } };
    if (cohort < kept.findIndex((field) => field.fieldId === role)) {
      kept.unshift(...kept.splice(kept.findIndex((field) => field.fieldId === role), 1));
    }
  }
  const numbered = kept.map((field, position) => ({ ...field, position }));
  if (checkConditions(numbered)) return { status: 409, code: "CONFLICT" };
  found.fields = numbered;
  found.setup = { ...setup, generatedFor: { startDate: event.startDate, endDate: event.endDate } };
  return toDetail(found);
}

/** The first, last, and worship slots: what the vehicle conditions read (#324). */
function slotEnds(setup: FormSetup): string {
  const slots: string[] = [];
  const columns = setupColumns(setup);
  setup.schedule.forEach((day, index) => {
    for (const column of columns) {
      if (day[column.key]) slots.push(`d${index + 1}_${column.key}${column.kind === "WORSHIP" ? "!" : ""}`);
    }
  });
  return JSON.stringify([slots[0] ?? null, slots.at(-1) ?? null, slots.filter((slot) => slot.endsWith("!"))]);
}

function defaultsOf(question: PresetQuestion): PresetDefaults {
  return {
    label: question.label,
    description: question.description,
    required: question.required,
    placeholder: question.config.placeholder ?? null,
    options: Object.fromEntries((question.config.options ?? []).map((option) => [option.optionId, option.label])),
  };
}

function untouched(field: StoredField): boolean {
  const defaults = field.presetDefaults;
  if (!defaults) return true;
  return (
    field.label === defaults.label &&
    field.description === defaults.description &&
    field.required === defaults.required &&
    (field.config.placeholder ?? null) === defaults.placeholder &&
    (field.config.options ?? []).every(
      (option) => defaults.options[option.optionId] === undefined || defaults.options[option.optionId] === option.label,
    )
  );
}

function mergePreset(field: StoredField, question: PresetQuestion, locked: boolean): StoredField {
  const before = field.presetDefaults ?? defaultsOf(question);
  const keep = <T,>(current: T, generatedBefore: T, generatedNow: T): T =>
    current === generatedBefore ? generatedNow : current;
  const config: FieldConfig = structuredClone(question.config);
  if ("placeholder" in config) {
    config.placeholder = keep(field.config.placeholder ?? null, before.placeholder, config.placeholder ?? null);
  }
  if (config.options) {
    const existing = new Map((field.config.options ?? []).map((option) => [option.optionId, option]));
    config.options = config.options.map((option) => {
      const was = existing.get(option.optionId);
      return was ? { ...option, label: keep(was.label, before.options[option.optionId], option.label) } : option;
    });
    if (locked) {
      const listed = new Set(config.options.map((option) => option.optionId));
      for (const option of field.config.options ?? []) {
        if (!listed.has(option.optionId)) config.options.push({ ...option, hidden: true });
      }
    }
  }
  return {
    ...field,
    label: keep(field.label, before.label, question.label),
    description: keep(field.description, before.description, question.description),
    required: field.required === before.required ? question.required : field.required,
    answerType: question.answerType,
    config,
    showWhen: question.showWhen,
    hidden: field.presetActive !== false && field.hidden,
    presetActive: true,
    presetDefaults: defaultsOf(question),
  };
}

function readSetup(body: unknown, days: number): FormSetup | FormFailure {
  if (!isRecord(body)) return invalid("setup");
  const { attendance, transport, schedule } = body;
  const flags = (value: unknown, keys: string[]) =>
    isRecord(value) && keys.every((key) => typeof value[key] === "boolean");
  if (!flags(body, ["gender", "middleGroup", "cell"])) return invalid("setup");
  // Name lists were added later: optional, empty when missing. A former newcomer switch is ignored.
  const names = (value: unknown) =>
    value === undefined || (Array.isArray(value) && value.every((item) => typeof item === "string" && item.trim().length <= 50));
  if (!names(body.middleGroups)) return invalid("middleGroups");
  if (!names(body.cells)) return invalid("cells");
  const clean = (value: unknown) => [
    ...new Set(((value as string[] | undefined) ?? []).map((item) => item.trim()).filter((item) => item !== "")),
  ];
  if (clean(body.middleGroups).length > 49) return invalid("middleGroups");
  if (clean(body.cells).length > 49) return invalid("cells");
  if (!flags(attendance, ["partial", "worshipOnly"])) return invalid("attendance");
  const mode = (attendance as Record<string, unknown>).mode;
  if (mode !== undefined && mode !== "RANGE" && mode !== "SLOTS" && mode !== "DAYS" && mode !== "DAY_SLOTS") return invalid("attendance");
  // #1328: a day-by-day event has no worship-only attendee.
  if ((mode === "DAYS" || mode === "DAY_SLOTS") && (attendance as Record<string, unknown>).worshipOnly === true) return invalid("attendance");
  const noLodging = (attendance as Record<string, unknown>).noLodging;
  if (noLodging !== undefined && typeof noLodging !== "boolean") return invalid("attendance");
  if (!flags(transport, ["groupBus", "worshipShuttle", "car", "publicTransit", "support"])) return invalid("transport");
  // partialByTime was added later (#324): optional, resolved by the caller.
  const byTime = (transport as Record<string, unknown>).partialByTime;
  if (byTime !== undefined && typeof byTime !== "boolean") return invalid("transport");
  // 구분 was added later (#1303): optional, resolved by the caller.
  if (body.roles !== undefined && typeof body.roles !== "boolean") return invalid("roles");
  // Unit words and columns were added later (#1320): optional, the usual ones when missing.
  const word = (value: unknown) => value === undefined || value === null || (typeof value === "string" && value.trim().length <= 20);
  if (!word(body.middleGroupWord)) return invalid("middleGroupWord");
  if (!word(body.cellWord)) return invalid("cellWord");
  if (body.newcomerOption !== undefined && typeof body.newcomerOption !== "boolean") return invalid("newcomerOption");
  const columns = body.columns === undefined || body.columns === null ? DEFAULT_COLUMNS : body.columns;
  const usualKinds: Record<string, string> = { breakfast: "BREAKFAST", lunch: "LUNCH", dinner: "DINNER", worship: "WORSHIP" };
  if (
    !Array.isArray(columns) ||
    columns.length === 0 ||
    columns.length > 6 ||
    new Set(columns.map((column) => (isRecord(column) ? column.key : null))).size !== columns.length ||
    !columns.every(
      (column) =>
        isRecord(column) &&
        typeof column.key === "string" &&
        typeof column.start === "string" &&
        /^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(column.start) &&
        (usualKinds[column.key]
          ? column.kind === usualKinds[column.key]
          : /^c[a-z0-9]{1,11}$/.test(column.key) && (column.kind === "MEAL" || column.kind === "WORSHIP") && typeof column.label === "string" && column.label.trim() !== ""),
    )
  ) {
    return invalid("columns");
  }
  const keys = (columns as SetupColumn[]).map((column) => column.key);
  if (
    !Array.isArray(schedule) ||
    schedule.length !== days ||
    !schedule.every((day) => isRecord(day) && Object.entries(day).every(([key, value]) => keys.includes(key) && typeof value === "boolean"))
  ) {
    return invalid("schedule");
  }
  const sorted = [...(columns as SetupColumn[])]
    .map((column) => ({ ...column, label: typeof column.label === "string" && column.label.trim() ? column.label.trim() : null }))
    .sort((a, b) => a.start.localeCompare(b.start));
  const usual = JSON.stringify(sorted) === JSON.stringify(DEFAULT_COLUMNS);
  return structuredClone({
    gender: body.gender,
    middleGroup: body.middleGroup,
    cell: body.cell,
    middleGroups: clean(body.middleGroups),
    cells: clean(body.cells),
    ...(cleanText(body.middleGroupWord) ? { middleGroupWord: cleanText(body.middleGroupWord) } : {}),
    ...(cleanText(body.cellWord) ? { cellWord: cleanText(body.cellWord) } : {}),
    ...(usual ? {} : { columns: sorted }),
    ...(body.newcomerOption === false ? { newcomerOption: false } : {}),
    attendance,
    schedule: (schedule as Record<string, boolean>[]).map((day) => Object.fromEntries(keys.map((key) => [key, day[key] === true]))),
    transport,
    roles: body.roles,
    ...(typeof body.version === "number" ? { version: body.version } : {}),
  }) as FormSetup;
}

/** Option ids, order, groups, hidden flags, and conditions. Labels and the placeholder are wording. */
function structureOf(config: FieldConfig): string {
  return JSON.stringify({
    ...config,
    placeholder: null,
    options: config.options?.map((option) => ({ ...option, label: "" })),
  });
}

function cleanText(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

export function reorderFields(eventId: string, formId: string, actorId: string, body: unknown): FormDetail | FormFailure {
  const found = forms.find((form) => form.eventId === eventId && form.formId === formId);
  if (!found) return { status: 404, code: "RESOURCE_NOT_FOUND" };
  const gate = requireWrite(eventId, actorId);
  if (gate) return gate;
  if (!isRecord(body) || !Array.isArray(body.fieldIds)) return invalid("fieldIds");
  const ids = body.fieldIds as unknown[];
  const byId = new Map(found.fields.map((field) => [field.fieldId, field]));
  if (ids.length !== found.fields.length || new Set(ids).size !== ids.length) return invalid("fieldIds");
  const ordered: StoredField[] = [];
  for (const id of ids) {
    const field = typeof id === "string" ? byId.get(id) : undefined;
    if (!field) return invalid("fieldIds");
    ordered.push({ ...field, position: ordered.length });
  }
  const conditions = checkConditions(ordered);
  if (conditions) return conditions;
  found.fields = ordered;
  return toDetail(found);
}

export function deleteField(eventId: string, formId: string, fieldId: string, actorId: string): null | FormFailure {
  const found = forms.find((form) => form.eventId === eventId && form.formId === formId);
  if (!found) return { status: 404, code: "RESOURCE_NOT_FOUND" };
  const gate = requireWrite(eventId, actorId);
  if (gate) return gate;
  const field = found.fields.find((item) => item.fieldId === fieldId);
  if (!field) return { status: 404, code: "RESOURCE_NOT_FOUND" };
  if (field.kind === "SYSTEM" || field.presetKey) return { status: 409, code: "CONFLICT" };
  if (found.submitted > 0) return { status: 409, code: "FIELD_LOCKED" };
  const target = found.fields.some(
    (item) =>
      points(item.showWhen, fieldId) || (item.config.options ?? []).some((option) => points(option.showWhen, fieldId)),
  );
  if (target) return { status: 409, code: "CONFLICT" };
  found.fields = found.fields.filter((item) => item.fieldId !== fieldId);
  return null;
}

/** Mock of PUT /start-notice (#1374) and /completion-notice (#406). Not locked by submitted applications. */
export function putNotice(
  key: "startNotice" | "completionNotice",
  eventId: string,
  formId: string,
  actorId: string,
  body: unknown,
): FormDetail | FormFailure {
  const found = forms.find((form) => form.eventId === eventId && form.formId === formId);
  if (!found) return { status: 404, code: "RESOURCE_NOT_FOUND" };
  const gate = requireWrite(eventId, actorId);
  if (gate) return gate;
  if (!isRecord(body) || !(key in body)) return invalid(key);
  const extra = Object.keys(body).find((name) => name !== key);
  if (extra) return invalid(extra);
  const value = body[key];
  if (value !== null && typeof value !== "string") return invalid(key);
  const text = value === null ? "" : value.replace(/\r\n?/g, "\n").trim();
  if ([...text].length > 1000) return invalid(key);
  found[key] = text === "" ? null : text;
  return toDetail(found);
}

/** The completion notice the public submit mock returns. */
export function completionNoticeOf(eventId: string, formId: string): string | null {
  return forms.find((form) => form.eventId === eventId && form.formId === formId)?.completionNotice ?? null;
}

/** The public submit mock calls this so the operator form reads as locked. */
export function markSubmitted(eventId: string, formId: string): void {
  const found = forms.find((form) => form.eventId === eventId && form.formId === formId);
  if (found) found.submitted += 1;
}

export function activateEvent(eventId: string, actorId: string, body: unknown): LifecycleResult | FormFailure {
  const event = eventById(eventId);
  if (!event) return { status: 404, code: "RESOURCE_NOT_FOUND" };
  const perms = permissionsFor(eventId, actorId, actorId);
  if ("status" in perms) return perms;
  const spaceOwner = spacesFor(actorId).some((space) => space.spaceId === event.spaceId && space.role === "OWNER");
  if (perms.role !== "OWNER") {
    if (spaceOwner) return { status: 403, code: "OVERRIDE_REQUIRED" };
    return { status: 403, code: "FORBIDDEN" };
  }
  if (!isRecord(body) || typeof body.expectedLifecycleVersion !== "number") {
    return { status: 400, code: "VALIDATION_FAILED", errors: [{ field: "expectedLifecycleVersion" }] };
  }
  const expected = body.expectedLifecycleVersion;
  if (event.lifecycleStatus === "ACTIVE") {
    return {
      outcome: "ALREADY_IN_STATE",
      lifecycleStatus: "ACTIVE",
      lifecycleVersion: event.lifecycleVersion,
      actedAs: "EVENT_OWNER",
    };
  }
  // DEC-111 §3: state, then the event day, then the version.
  if (event.lifecycleStatus !== "DRAFT") return { status: 409, code: "INVALID_STATE_TRANSITION" };
  const blocked = eventDayBlock(event.startDate, event.endDate, eventZoneOf(event.eventId));
  if (blocked) return blocked;
  if (event.lifecycleVersion !== expected) {
    return {
      status: 409,
      code: "CONCURRENT_MODIFICATION",
      lifecycleVersion: event.lifecycleVersion,
      currentStatus: event.lifecycleStatus,
    };
  }
  const next = expected + 1;
  setLifecycle(eventId, "ACTIVE", next);
  return { outcome: "TRANSITIONED", lifecycleStatus: "ACTIVE", lifecycleVersion: next, actedAs: "EVENT_OWNER" };
}

/** Mock of POST /end: event OWNER only, DRAFT or ACTIVE → ENDED (DEC-111 §4), open tasks need acknowledgeWarnings. */
export function endEvent(
  eventId: string,
  actorId: string,
  body: unknown,
  openTasks: number,
): LifecycleResult | FormFailure {
  const event = eventById(eventId);
  if (!event) return { status: 404, code: "RESOURCE_NOT_FOUND" };
  const perms = permissionsFor(eventId, actorId, actorId);
  if ("status" in perms) return perms;
  if (perms.role !== "OWNER") return { status: 403, code: "FORBIDDEN" };
  if (!isRecord(body) || typeof body.expectedLifecycleVersion !== "number") {
    return { status: 400, code: "VALIDATION_FAILED", errors: [{ field: "expectedLifecycleVersion" }] };
  }
  if (event.lifecycleStatus === "ENDED") {
    return { outcome: "ALREADY_IN_STATE", lifecycleStatus: "ENDED", lifecycleVersion: event.lifecycleVersion, actedAs: "EVENT_OWNER" };
  }
  if (event.lifecycleVersion !== body.expectedLifecycleVersion) {
    return {
      status: 409,
      code: "CONCURRENT_MODIFICATION",
      lifecycleVersion: event.lifecycleVersion,
      currentStatus: event.lifecycleStatus,
    };
  }
  if (!notEnded(event.lifecycleStatus)) return { status: 409, code: "INVALID_STATE_TRANSITION" };
  if (openTasks > 0 && body.acknowledgeWarnings !== true) {
    return { status: 409, code: "CONFIRMATION_REQUIRED", warnings: { openTasks } };
  }
  const next = event.lifecycleVersion + 1;
  setLifecycle(eventId, "ENDED", next);
  return { outcome: "TRANSITIONED", lifecycleStatus: "ENDED", lifecycleVersion: next, actedAs: "EVENT_OWNER" };
}

/**
 * Mock of POST /reopen: event OWNER only, reason required (1–500 chars). ENDED goes back to ACTIVE once the
 * first event day has come, and to DRAFT before it or without a start date (DEC-111 §5).
 */
export function reopenEvent(eventId: string, actorId: string, body: unknown): LifecycleResult | FormFailure {
  const event = eventById(eventId);
  if (!event) return { status: 404, code: "RESOURCE_NOT_FOUND" };
  const perms = permissionsFor(eventId, actorId, actorId);
  if ("status" in perms) return perms;
  if (perms.role !== "OWNER") return { status: 403, code: "FORBIDDEN" };
  if (!isRecord(body) || typeof body.expectedLifecycleVersion !== "number") {
    return { status: 400, code: "VALIDATION_FAILED", errors: [{ field: "expectedLifecycleVersion" }] };
  }
  if (typeof body.reason !== "string" || body.reason.trim().length === 0 || body.reason.length > 500) {
    return { status: 400, code: "VALIDATION_FAILED", errors: [{ field: "reason" }] };
  }
  const target = event.startDate && seoulToday(new Date(), eventZoneOf(event.eventId)) >= event.startDate ? "ACTIVE" : "DRAFT";
  if (event.lifecycleStatus === target) {
    return { outcome: "ALREADY_IN_STATE", lifecycleStatus: target, lifecycleVersion: event.lifecycleVersion, actedAs: "EVENT_OWNER" };
  }
  if (event.lifecycleVersion !== body.expectedLifecycleVersion) {
    return {
      status: 409,
      code: "CONCURRENT_MODIFICATION",
      lifecycleVersion: event.lifecycleVersion,
      currentStatus: event.lifecycleStatus,
    };
  }
  if (event.lifecycleStatus !== "ENDED") return { status: 409, code: "INVALID_STATE_TRANSITION" };
  const next = event.lifecycleVersion + 1;
  setLifecycle(eventId, target, next);
  return { outcome: "TRANSITIONED", lifecycleStatus: target, lifecycleVersion: next, actedAs: "EVENT_OWNER" };
}

function requireRead(eventId: string, actorId: string): FormFailure | null {
  if (!eventById(eventId)) return { status: 404, code: "RESOURCE_NOT_FOUND" };
  const perms = permissionsFor(eventId, actorId, actorId);
  if (!("status" in perms)) {
    if (perms.effective.includes("EVENT_READ")) return null;
    return { status: 403, code: "FORBIDDEN" };
  }
  const event = eventById(eventId);
  const spaceRole = event
    ? spacesFor(actorId).find((space) => space.spaceId === event.spaceId)?.role
    : undefined;
  if (spaceRole === "OWNER" || spaceRole === "ADMIN") return null;
  return perms;
}

function requireWrite(eventId: string, actorId: string): FormFailure | null {
  const read = requireRead(eventId, actorId);
  if (read) return read;
  const perms = permissionsFor(eventId, actorId, actorId);
  if ("status" in perms) return perms;
  if (!perms.effective.includes("FORM_WRITE")) return { status: 403, code: "FORBIDDEN" };
  return null;
}

function readCustomLabel(body: unknown): string | null | FormFailure {
  if (body == null) return null;
  if (!isRecord(body)) return { status: 400, code: "VALIDATION_FAILED", errors: [{ field: "customLabel" }] };
  for (const key of Object.keys(body)) {
    if (key !== "customLabel") return { status: 400, code: "VALIDATION_FAILED", errors: [{ field: key }] };
  }
  if (!("customLabel" in body) || body.customLabel == null) return null;
  if (typeof body.customLabel !== "string") {
    return { status: 400, code: "VALIDATION_FAILED", errors: [{ field: "customLabel" }] };
  }
  return checkedLabel(body.customLabel, "customLabel");
}

function readLabel(body: unknown): string | FormFailure {
  if (!isRecord(body)) return { status: 400, code: "VALIDATION_FAILED", errors: [{ field: "label" }] };
  for (const key of Object.keys(body)) {
    if (key !== "label") return { status: 400, code: "VALIDATION_FAILED", errors: [{ field: key }] };
  }
  if (typeof body.label !== "string") return { status: 400, code: "VALIDATION_FAILED", errors: [{ field: "label" }] };
  return checkedLabel(body.label, "label");
}

/** `acceptingApplications`, `acceptingEdits` (DEC-078 §6), or both. */
function readAccepting(body: unknown): { acceptingApplications?: boolean; acceptingEdits?: boolean } | FormFailure {
  if (!isRecord(body)) return { status: 400, code: "VALIDATION_FAILED", errors: [{ field: "acceptingApplications" }] };
  for (const key of Object.keys(body)) {
    if (key !== "acceptingApplications" && key !== "acceptingEdits") {
      return { status: 400, code: "VALIDATION_FAILED", errors: [{ field: key }] };
    }
  }
  const out: { acceptingApplications?: boolean; acceptingEdits?: boolean } = {};
  for (const key of ["acceptingApplications", "acceptingEdits"] as const) {
    if (body[key] === undefined) continue;
    if (typeof body[key] !== "boolean") return { status: 400, code: "VALIDATION_FAILED", errors: [{ field: key }] };
    out[key] = body[key];
  }
  if (out.acceptingApplications === undefined && out.acceptingEdits === undefined) {
    return { status: 400, code: "VALIDATION_FAILED", errors: [{ field: "acceptingApplications" }] };
  }
  return out;
}

function checkedLabel(value: string, field: string): string | FormFailure {
  const trimmed = value.trim();
  if (trimmed.length < 1 || trimmed.length > LABEL_MAX) {
    return { status: 400, code: "VALIDATION_FAILED", errors: [{ field }] };
  }
  return trimmed;
}

function isFormFailure(value: unknown): value is FormFailure {
  return typeof value === "object" && value !== null && "status" in value && "code" in value;
}

function toDetail(form: StoredForm): FormDetail {
  const stored = [...form.fields].sort((left, right) => left.position - right.position);
  const consents = pinnedConsents(stored);
  const fields = [...stored.filter((field) => !consents.includes(field as (typeof consents)[number])), ...(consents as StoredField[])]
    .map((field, position) => ({ ...field, position }));
  return {
    formId: form.formId,
    acceptingApplications: form.acceptingApplications,
    acceptingEdits: form.acceptingEdits,
    opensAt: form.opensAt,
    closesAt: form.closesAt,
    registration: registrationOf(form),
    fields: structuredClone(fields).map((field) => {
      delete field.presetDefaults;
      return field;
    }),
    locked: form.submitted > 0,
    setup: structuredClone(form.setup),
    startNotice: form.startNotice,
    completionNotice: form.completionNotice,
  };
}

/** The 또래 question in the event's word (#1302), as OperatorFormService#create writes it. */
function cohortField(eventId: string): StoredField {
  const question = cohortQuestion(parseWordKeys(eventById(eventId)?.words).cohort);
  return { ...systemField("COHORT", question.label, 2), description: question.description, config: question.config };
}

/** #1302: a new 또래 word rewrites the question (the caller checked that no application is in). */
export function followCohortWord(eventId: string): void {
  const form = forms.find((candidate) => candidate.eventId === eventId);
  const field = form?.fields.find((candidate) => candidate.systemKey === "COHORT");
  if (!form || !field) return;
  const fresh = cohortField(eventId);
  Object.assign(field, { label: fresh.label, description: fresh.description, config: fresh.config });
}

function systemField(systemKey: "NAME" | "PHONE" | "COHORT", label: string, position: number): StoredField {
  return {
    fieldId: crypto.randomUUID(),
    kind: "SYSTEM",
    systemKey,
    label,
    position,
    answerType: "SHORT_TEXT",
    required: true,
    description: systemKey === "COHORT" ? "출생연도 뒤 두 자리를 적어 주세요." : null,
    config:
      systemKey === "PHONE"
        ? { maxLength: 50, format: "PHONE", placeholder: null }
        : systemKey === "COHORT"
          ? { maxLength: 2, format: "DIGITS", placeholder: "예: 94" }
          : { maxLength: 200, format: "NONE", placeholder: null },
    showWhen: null,
    hidden: false,
    presetKey: null,
    presetActive: null,
  };
}

function customField(
  label: string,
  position: number,
  answerType: AnswerType,
  config: FieldConfig,
  required: boolean,
  description: string | null,
  showWhen: ShowWhen | null,
  hidden: boolean,
): StoredField {
  return {
    fieldId: crypto.randomUUID(),
    kind: "CUSTOM",
    systemKey: null,
    label,
    position,
    answerType,
    required,
    description,
    config,
    showWhen,
    hidden,
    presetKey: null,
    presetActive: null,
  };
}

function readType(value: unknown): AnswerType | null {
  return ANSWER_TYPES.find((type) => type === value) ?? null;
}

/** Defaults match the server (DEC-068 §1). */
function defaultConfig(type: AnswerType): FieldConfig {
  switch (type) {
    case "SHORT_TEXT":
      return { maxLength: 200, format: "NONE", placeholder: null };
    case "LONG_TEXT":
      return { maxLength: 1000, placeholder: null };
    case "SINGLE_CHOICE":
      return { options: [], allowOther: false, display: "LIST" };
    case "MULTI_CHOICE":
      return { options: [], allowOther: false, minSelect: 0, maxSelect: null };
    case "DROPDOWN":
      return { options: [] };
    case "DATE":
    case "DATE_RANGE":
      return { includeTime: false, min: null, max: null };
    case "NUMBER":
      return { min: null, max: null, unit: null };
    case "YES_NO":
      return { style: "YES_NO", yesLabel: null, noLabel: null };
  }
}

/** A light copy of the server rules: defaults, option ids, and required options. */
function readConfig(type: AnswerType, raw: unknown, previous: StoredField | null): FieldConfig | FormFailure {
  const input = raw == null ? {} : raw;
  if (!isRecord(input)) return invalid("config");
  const base = defaultConfig(type);
  const allowed = new Set(Object.keys(base));
  if (Object.keys(input).some((key) => !allowed.has(key))) return invalid("config");
  const merged: FieldConfig = { ...base, ...(input as FieldConfig) };
  if (CHOICE_TYPES.includes(type)) {
    const options = input.options;
    if (!Array.isArray(options) || options.length === 0 || options.length > 50) return invalid("config");
    const known = new Set((previous?.config.options ?? []).map((option) => option.optionId));
    const next: FieldOption[] = [];
    for (const option of options as unknown[]) {
      if (!isRecord(option) || typeof option.label !== "string" || !option.label.trim()) return invalid("config");
      if (option.optionId != null && (typeof option.optionId !== "string" || !known.has(option.optionId))) {
        return invalid("config");
      }
      next.push({
        optionId: typeof option.optionId === "string" ? option.optionId : `opt_${crypto.randomUUID().slice(0, 8)}`,
        label: option.label.trim(),
        group: typeof option.group === "string" && option.group.trim() ? option.group.trim() : null,
        hidden: option.hidden === true,
        showWhen: readShowWhen(option.showWhen),
        ...(option.end === true ? { end: true } : {}),
      });
    }
    merged.options = next;
  }
  return merged;
}

function readShowWhen(value: unknown): ShowWhen | null {
  for (const key of ["anyOf", "allOf"] as const) {
    if (isRecord(value) && Array.isArray(value[key])) {
      const clauses = (value[key] as unknown[])
        .map(readShowWhen)
        .filter((clause): clause is Condition => !!clause && !("anyOf" in clause) && !("allOf" in clause));
      if (clauses.length === 0) return null;
      return key === "anyOf" ? { anyOf: clauses } : { allOf: clauses };
    }
  }
  if (!isRecord(value) || typeof value.fieldId !== "string") return null;
  if (Array.isArray(value.optionIds)) {
    return { fieldId: value.fieldId, optionIds: value.optionIds.map(String), ...(value.not === true ? { not: true } : {}) };
  }
  if (typeof value.equals === "boolean") return { fieldId: value.fieldId, equals: value.equals };
  return null;
}

function points(when: ShowWhen | null, fieldId: string): boolean {
  return !!when && conditionClauses(when).some((clause) => clause.fieldId === fieldId);
}

function sameCondition(left: ShowWhen | null, right: ShowWhen | null): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

/** A condition points at an earlier CUSTOM choice or yes/no question, and its options exist. */
function checkConditions(fields: StoredField[]): FormFailure | null {
  const byId = new Map(fields.map((field) => [field.fieldId, field]));
  for (const field of fields) {
    const checks: [ShowWhen | null, string][] = [[field.showWhen, "showWhen"]];
    for (const option of field.config.options ?? []) checks.push([option.showWhen, "config"]);
    for (const [when, name] of checks) {
      if (!when) continue;
      if ("anyOf" in when || "allOf" in when) {
        const count = conditionClauses(when).length;
        if (count < 2 || count > 5) return invalid(name);
      }
      for (const condition of conditionClauses(when)) {
      const target = byId.get(condition.fieldId);
      if (!target || target.kind === "SYSTEM" || target.position >= field.position) return invalid(name);
      if (target.answerType === "YES_NO") {
        if (!("equals" in condition)) return invalid(name);
        continue;
      }
      if (!CHOICE_TYPES.includes(target.answerType) || !("optionIds" in condition)) return invalid(name);
      const ids = new Set((target.config.options ?? []).map((option) => option.optionId));
      if (condition.optionIds.length === 0 || condition.optionIds.some((id) => !ids.has(id))) return invalid(name);
      }
    }
  }
  return null;
}

function invalid(field: string): FormFailure {
  return { status: 400, code: "VALIDATION_FAILED", errors: [{ field }] };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
