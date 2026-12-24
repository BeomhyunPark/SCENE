import { apiRequest } from "./client";
import type { ItemPage } from "./types";

export type FormFieldKind = "SYSTEM" | "CUSTOM";

/** Question types (DEC-068). */
export type AnswerType =
  | "SHORT_TEXT"
  | "LONG_TEXT"
  | "SINGLE_CHOICE"
  | "MULTI_CHOICE"
  | "DROPDOWN"
  | "DATE"
  | "DATE_RANGE"
  | "NUMBER"
  | "YES_NO";

/**
 * `optionIds` for a choice target, `equals` for a yes/no target. `not` (choice only) turns it
 * around: it holds when none of those options is picked, unanswered included (#1341).
 */
export type Condition = { fieldId: string; optionIds: string[]; not?: boolean } | { fieldId: string; equals: boolean };

/**
 * One condition, `anyOf` 2–5 of them (true when any is true) or `allOf` 2–5 (true when all are),
 * no nesting. The server makes `anyOf` only on generated transport options when `partialByTime` is
 * on (#324). The question editor shows it read-only; it builds one condition or `allOf`.
 */
export type ShowWhen = Condition | { anyOf: Condition[] } | { allOf: Condition[] };

export function conditionClauses(when: ShowWhen): Condition[] {
  if ("anyOf" in when) return when.anyOf;
  if ("allOf" in when) return when.allOf;
  return [when];
}

/** True when the condition is absent or holds against the stored answer `answerOf` returns. */
export function conditionHolds(
  when: ShowWhen | null,
  answerOf: (fieldId: string) => Record<string, unknown> | null | undefined,
): boolean {
  if (!when) return true;
  const clauses = conditionClauses(when);
  return "allOf" in when ? clauses.every((clause) => clauseHolds(clause, answerOf)) : clauses.some((clause) => clauseHolds(clause, answerOf));
}

function clauseHolds(clause: Condition, answerOf: (fieldId: string) => Record<string, unknown> | null | undefined): boolean {
  const answer = answerOf(clause.fieldId);
  if ("equals" in clause) return !!answer && answer.value === clause.equals;
  const ids = answer ? [answer.optionId, ...(Array.isArray(answer.optionIds) ? answer.optionIds : [])] : [];
  const picked = ids.some((id) => typeof id === "string" && clause.optionIds.includes(id));
  return clause.not ? !picked : picked;
}

export type FieldOption = {
  optionId: string;
  label: string;
  group: string | null;
  hidden: boolean;
  showWhen: ShowWhen | null;
  /** Picking it ends the form (#1341): later questions are skipped, the basic ones and consents stay. */
  end?: boolean;
};

/** True when the stored answer picks an option that ends the form (#1341). */
export function answerEnds(field: FormField, answer: Record<string, unknown> | null | undefined): boolean {
  if (!answer) return false;
  const ending = new Set((field.config.options ?? []).filter((option) => option.end).map((option) => option.optionId));
  if (ending.size === 0) return false;
  const ids = [answer.optionId, ...(Array.isArray(answer.optionIds) ? answer.optionIds : [])];
  return ids.some((id) => typeof id === "string" && ending.has(id));
}

/**
 * The 동의 questions that close the form (DEC-148), as ConsentOrder on the server: every 동의 체크
 * question no condition points at, the general 개인정보 one after the others.
 */
export function pinnedConsents(fields: readonly FormField[]): FormField[] {
  const targets = new Set<string>();
  const collect = (value: unknown): void => {
    if (typeof value !== "object" || value === null) return;
    if ("fieldId" in value && typeof value.fieldId === "string") targets.add(value.fieldId);
    Object.values(value).forEach(collect);
  };
  for (const field of fields) collect([field.showWhen, field.config]);
  const rank = (field: FormField) => (field.presetKey === "CONSENT" ? 1 : 0);
  return fields
    .filter((field) => field.answerType === "YES_NO" && field.config.style === "CONSENT" && !targets.has(field.fieldId))
    .sort((left, right) => rank(left) - rank(right));
}

/** Questions still asked after an ending answer: the basic ones and consents (#1341). */
export function askedAfterEnd(field: FormField): boolean {
  return field.kind === "SYSTEM" || (field.answerType === "YES_NO" && field.config.style === "CONSENT");
}

/** The server returns every key with defaults filled in. Keys depend on the answer type. */
export type FieldConfig = {
  maxLength?: number;
  /** The 또래 question with `format: DIGITS` (#1302): at least this many digits; absent reads 2. */
  minLength?: number;
  format?: "NONE" | "PHONE" | "DIGITS";
  placeholder?: string | null;
  options?: FieldOption[];
  allowOther?: boolean;
  display?: "LIST" | "BUTTONS";
  minSelect?: number;
  maxSelect?: number | null;
  includeTime?: boolean;
  min?: string | number | null;
  max?: string | number | null;
  unit?: string | null;
  style?: "YES_NO" | "CONSENT";
  yesLabel?: string | null;
  noLabel?: string | null;
};

export type FormField = {
  fieldId: string;
  kind: FormFieldKind;
  systemKey: string | null;
  label: string;
  position: number;
  answerType: AnswerType;
  required: boolean;
  description: string | null;
  config: FieldConfig;
  showWhen: ShowWhen | null;
  hidden: boolean;
  /** Fixed key of a question the form setup generated (DEC-070). Null on other questions. */
  presetKey: string | null;
  /** False when the form setup turned the generated question off. Null on other questions. */
  presetActive: boolean | null;
};

/**
 * One event day on the setup card: which columns it has, by column key (#1320). The four usual keys
 * are `breakfast`, `lunch`, `dinner` and `worship`; a column the operator added has a `c…` key.
 */
export type SetupDay = Record<string, boolean>;

/**
 * A column's kind (#1320). The four usual columns keep their own; one the operator adds is `MEAL`
 * (counted in 식수) or `WORSHIP` (not counted).
 */
export type SetupColumnKind = "BREAKFAST" | "LUNCH" | "DINNER" | "WORSHIP" | "MEAL";

/**
 * One slot a day can have (#1320). `label` is null for the usual word (아침, 점심, 저녁, the event's
 * word for 집회). `start` (`HH:mm`) is the time a new schedule item of the slot gets, and orders the
 * columns.
 */
export type SetupColumn = { key: string; label: string | null; kind: SetupColumnKind; start: string };

/** The columns every setup has unless the operator changes them. */
export const DEFAULT_COLUMNS: readonly SetupColumn[] = [
  { key: "breakfast", label: null, kind: "BREAKFAST", start: "08:00" },
  { key: "lunch", label: null, kind: "LUNCH", start: "12:00" },
  { key: "dinner", label: null, kind: "DINNER", start: "18:00" },
  { key: "worship", label: null, kind: "WORSHIP", start: "19:30" },
];

const USUAL_WORDS: Record<string, string> = { breakfast: "아침", lunch: "점심", dinner: "저녁" };

/** A setup's columns, in time order: the usual four when it has none of its own. */
export function setupColumns(setup: Pick<FormSetup, "columns"> | null | undefined): readonly SetupColumn[] {
  const columns = setup?.columns;
  return columns && columns.length > 0 ? columns : DEFAULT_COLUMNS;
}

/** What the setup calls its two units of 소속 (#1320). */
export function unitWords(setup: Pick<FormSetup, "middleGroupWord" | "cellWord"> | null | undefined): { middle: string; cell: string } {
  return { middle: setup?.middleGroupWord?.trim() || "중그룹", cell: setup?.cellWord?.trim() || "셀" };
}

/** A column's word: its own label, or the usual word, the 집회 column saying `meeting`. */
export function columnWord(column: SetupColumn, meeting: string): string {
  if (column.label) return column.label;
  if (column.key === "worship") return meeting;
  return USUAL_WORDS[column.key] ?? column.key;
}

/**
 * How a partial attendee tells which slots they attend (DEC-074). `RANGE` asks only the arrival and
 * departure slot and counts every slot between; `SLOTS` asks each meal and service (DEC-070).
 */
/**
 * `DAYS` (#1328): partial attendees choose the days they come, in `MEALS` (`opt_d<day>`), and every
 * slot of a chosen day counts. `DAY_SLOTS` (DEC-147): they choose the slots of each day instead.
 */
export type AttendanceMode = "RANGE" | "SLOTS" | "DAYS" | "DAY_SLOTS";

/** Partial attendees come day by day and sleep no night. */
export function dayByDay(mode: AttendanceMode): boolean {
  return mode === "DAYS" || mode === "DAY_SLOTS";
}

/** The operator's answers on the form setup card (DEC-070). The server builds questions from it. */
export type FormSetup = {
  gender: boolean;
  middleGroup: boolean;
  cell: boolean;
  /**
   * Names to choose from, one per entry (DEC-070 Follow-up 2026-11-17). With names the question is a
   * dropdown and the first one may also offer 새가족; without, it stays a free answer. A setup
   * saved before the lists existed has none.
   */
  middleGroups: string[];
  cells: string[];
  /** What the event calls its two units of 소속 (#1320). Missing or null is 중그룹 and 셀. */
  middleGroupWord?: string | null;
  cellWord?: string | null;
  /**
   * The first 소속 list ends with 새가족 (#1320). Missing is true, as every setup was before; a
   * church with its own 새가족 group, or a children's event, turns it off.
   */
  newcomerOption?: boolean;
  /** The day table's columns (#1320). Missing is the usual 아침·점심·저녁·집회. */
  columns?: SetupColumn[];
  /** `mode` is always in a response. A setup saved before DEC-074 reads as `SLOTS`. */
  /**
   * `noLodging` (DEC-074 Follow-up 2026-11-17) asks commuters to check 숙박하지 않아요 (place by event type, DEC-128).
   * A setup saved before it reads as false; leaving it out keeps the stored value.
   */
  attendance: { partial: boolean; worshipOnly: boolean; mode: AttendanceMode; noLodging?: boolean };
  /** One entry per event day, in date order. */
  schedule: SetupDay[];
  transport: {
    groupBus: boolean;
    worshipShuttle: boolean;
    car: boolean;
    publicTransit: boolean;
    support: boolean;
    /**
     * Partial attendees see the church vehicles only when they come or leave with them (#324).
     * Has no effect while partial attendance is off. Always in a response; a setup saved before
     * the key reads as false.
     */
    partialByTime: boolean;
  };
  /**
   * 구분 (#1303): asks first whether the applicant is a 참가자 or a 교사·스태프. A setup saved before
   * it reads as false; leaving it out keeps the stored value.
   */
  roles?: boolean;
  /**
   * Which rules made the questions (#1384). The server sets it on a form's first setup and keeps it;
   * one saved before it has none, and its questions keep their conditions.
   */
  version?: number;
  /** The event period the questions were generated for. Set by the server. */
  generatedFor?: { startDate: string; endDate: string; dates?: string[] };
};

/**
 * Whether the form takes applications now, decided by the server on each request (DEC-095):
 * the "신청 받기" switch narrowed by the period. `SCHEDULED` waits for `opensAt`.
 */
export type Registration = "OPEN" | "SCHEDULED" | "CLOSED";

export type FormListItem = {
  formId: string;
  /** The stored "신청 받기" switch. Read `registration` for whether it is open now. */
  acceptingApplications: boolean;
  /** "신청 수정 받기" (DEC-078 §6), separate from accepting applications. */
  acceptingEdits: boolean;
  /** Registration period as `+09:00` times, or null (DEC-095). */
  opensAt: string | null;
  closesAt: string | null;
  registration: Registration;
};

export type FormDetail = FormListItem & {
  fields: FormField[];
  /** True once a submitted application exists (DEC-068 edit lock). */
  locked: boolean;
  /** Null until the first setup is saved. */
  setup: FormSetup | null;
  /** Plain text above the questions on the apply page (#1374). Null when there is none. Never locked. */
  startNotice: string | null;
  /** Plain text shown after submit (#406). Null when there is none. Never locked. */
  completionNotice: string | null;
};

/** The limit of both notices, same as the server: code points after line breaks become LF. */
export const FORM_NOTICE_MAX = 1000;

/** The length the server counts: CRLF and CR become LF, and outer blank space is dropped. */
export function formNoticeLength(text: string): number {
  return [...text.replace(/\r\n?/g, "\n").trim()].length;
}

/** An option sent to the server. A new option has no `optionId`. */
export type OptionInput = {
  optionId?: string;
  label: string;
  group?: string | null;
  hidden?: boolean;
  showWhen?: ShowWhen | null;
  end?: boolean;
};

export type FieldConfigInput = Omit<FieldConfig, "options"> & { options?: OptionInput[] };

export type FieldInput = {
  label: string;
  answerType?: AnswerType;
  required?: boolean;
  description?: string | null;
  config?: FieldConfigInput;
  showWhen?: ShowWhen | null;
  hidden?: boolean;
};

export function listForms(
  eventId: string,
  query: { page: number; size: number },
): Promise<ItemPage<FormListItem>> {
  return apiRequest(`/api/v1/operator/events/${eventId}/forms`, {
    query: { page: query.page, size: query.size },
  });
}

export function createForm(eventId: string, input: { customLabel?: string } = {}): Promise<FormDetail> {
  const body: { customLabel?: string } = {};
  if (input.customLabel !== undefined) body.customLabel = input.customLabel;
  return apiRequest(`/api/v1/operator/events/${eventId}/forms`, { method: "POST", body });
}

export function getForm(eventId: string, formId: string): Promise<FormDetail> {
  return apiRequest(`/api/v1/operator/events/${eventId}/forms/${formId}`);
}

export function setAccepting(
  eventId: string,
  formId: string,
  acceptingApplications: boolean,
): Promise<FormDetail> {
  return apiRequest(`/api/v1/operator/events/${eventId}/forms/${formId}`, {
    method: "PATCH",
    body: { acceptingApplications },
  });
}

/**
 * Saves the registration period (DEC-095). A time turns the switch on (a reservation) and needs an
 * ACTIVE event; two nulls clear the period and keep the form as open or closed as it is now.
 */
export function setPeriod(
  eventId: string,
  formId: string,
  opensAt: string | null,
  closesAt: string | null,
): Promise<FormDetail> {
  return apiRequest(`/api/v1/operator/events/${eventId}/forms/${formId}`, {
    method: "PATCH",
    body: { opensAt, closesAt },
  });
}

/**
 * "신청 수정 받기" (DEC-078 §6), separate from taking applications. `true` only while the event is
 * ACTIVE (otherwise `409 INVALID_STATE_TRANSITION`); `false` always. Needs `FORM_WRITE`.
 */
export function setAcceptingEdits(eventId: string, formId: string, acceptingEdits: boolean): Promise<FormDetail> {
  return apiRequest(`/api/v1/operator/events/${eventId}/forms/${formId}`, {
    method: "PATCH",
    body: { acceptingEdits },
  });
}

export function addField(eventId: string, formId: string, input: FieldInput): Promise<FormDetail> {
  return apiRequest(`/api/v1/operator/events/${eventId}/forms/${formId}/fields`, {
    method: "POST",
    body: input,
  });
}

/**
 * Sends only the keys that changed. A SYSTEM field takes `label`, `description`, and
 * `config.placeholder`; 또래 also takes `hidden`. A generated question takes wording, `required`,
 * and `hidden` (DEC-070).
 */
export function updateField(
  eventId: string,
  formId: string,
  fieldId: string,
  changes: Partial<FieldInput>,
): Promise<FormDetail> {
  return apiRequest(`/api/v1/operator/events/${eventId}/forms/${formId}/fields/${fieldId}`, {
    method: "PATCH",
    body: changes,
  });
}

export function reorderFields(eventId: string, formId: string, fieldIds: string[]): Promise<FormDetail> {
  return apiRequest(`/api/v1/operator/events/${eventId}/forms/${formId}/fields/order`, {
    method: "PUT",
    body: { fieldIds },
  });
}

export function deleteField(eventId: string, formId: string, fieldId: string): Promise<void> {
  return apiRequest(`/api/v1/operator/events/${eventId}/forms/${formId}/fields/${fieldId}`, {
    method: "DELETE",
  });
}

/** Saves or clears the start notice (#1374). Blank text clears it. */
export function putStartNotice(eventId: string, formId: string, startNotice: string | null): Promise<FormDetail> {
  return apiRequest(`/api/v1/operator/events/${eventId}/forms/${formId}/start-notice`, {
    method: "PUT",
    body: { startNotice },
  });
}

/** Saves or clears the completion notice. Blank text clears it. */
export function putCompletionNotice(
  eventId: string,
  formId: string,
  completionNotice: string | null,
): Promise<FormDetail> {
  return apiRequest(`/api/v1/operator/events/${eventId}/forms/${formId}/completion-notice`, {
    method: "PUT",
    body: { completionNotice },
  });
}

/** Saves the form setup. The server adds, hides, or removes generated questions to match. */
export function putSetup(eventId: string, formId: string, setup: FormSetup): Promise<FormDetail> {
  // generatedFor is the server's note on the last save and is not sent back.
  const body = {
    gender: setup.gender,
    middleGroup: setup.middleGroup,
    cell: setup.cell,
    middleGroups: setup.middleGroups,
    cells: setup.cells,
    middleGroupWord: setup.middleGroupWord?.trim() || null,
    cellWord: setup.cellWord?.trim() || null,
    columns: setupColumns(setup),
    newcomerOption: setup.newcomerOption !== false,
    attendance: setup.attendance,
    // Only the columns the setup has: a removed column's checks go with it.
    schedule: setup.schedule.map((day) => Object.fromEntries(setupColumns(setup).map((column) => [column.key, day[column.key] === true]))),
    transport: setup.transport,
    // Sent only when the setup has it (#1303): leaving it out keeps the stored value.
    ...(setup.roles === undefined ? {} : { roles: setup.roles }),
  };
  return apiRequest(`/api/v1/operator/events/${eventId}/forms/${formId}/setup`, {
    method: "PUT",
    body,
  });
}
