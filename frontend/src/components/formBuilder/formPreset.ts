import type { EventFeature } from "../../api/eventFeatures";
import type { EventType } from "../../api/events";
import { josa } from "../../api/eventWords";
import type { AnswerType, Condition, FieldConfig, FieldOption, FormSetup, ShowWhen } from "../../api/forms";
import { columnWord, dayByDay, setupColumns, unitWords } from "../../api/forms";
import type { PresetWording } from "./presetWording";

/**
 * The questions the server generates (DEC-070, backend `FormPreset`), with the same keys, option ids
 * and conditions: the example picker previews a form before it is made (#1385), and the mock server
 * makes its forms with them. The backend integration tests are the source of truth.
 */
export const PRESET_ORDER = [
  "ROLE",
  "GENDER",
  "MIDDLE_GROUP",
  "CELL",
  "NEWCOMER",
  "ATTENDANCE",
  "ARRIVAL_AT",
  "DEPARTURE_AT",
  "ARRIVAL_SLOT",
  "DEPARTURE_SLOT",
  "LODGING",
  "NO_LODGING",
  "MEALS",
  "PARTIAL_NOTE",
  "TRANSPORT_IN",
  "SHUTTLE_IN",
  "CARPOOL_OFFER",
  "CARPOOL_SEATS",
  "CARPOOL_AREA",
  "CARPOOL_NOTE",
  "CARPOOL_PICKUP",
  "MOBILITY_IN",
  "TRANSPORT_OUT",
  "SHUTTLE_OUT",
  "MOBILITY_OUT",
  "CONSENT",
];

export type PresetQuestion = {
  key: string;
  label: string;
  description: string | null;
  answerType: AnswerType;
  required: boolean;
  config: FieldConfig;
  showWhen: ShowWhen | null;
};

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];
const ORDINALS = ["첫째", "둘째", "셋째", "넷째", "다섯째", "여섯째", "일곱째", "여덟째", "아홉째"];
const SUPPORT_NOTICE = "이동 지원은 꼭 맞춰 드리지 못할 수 있어요. 탑승 위치가 원하는 곳과 다를 수 있어요.";

/** Days from `start` to `end`, both included. Dates are `YYYY-MM-DD`. */
export function eventDays(start: string, end: string): number {
  return Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000) + 1;
}

function dateAt(start: string, offset: number): Date {
  return new Date(Date.parse(`${start}T00:00:00Z`) + offset * 86_400_000);
}

/** Example: `1월 22일 (금)`. */
export function dayLabel(start: string, offset: number): string {
  const date = dateAt(start, offset);
  return `${date.getUTCMonth() + 1}월 ${date.getUTCDate()}일 (${WEEKDAYS[date.getUTCDay()]})`;
}

function option(optionId: string, label: string, extra: Partial<FieldOption> = {}): FieldOption {
  return { optionId, label, group: null, hidden: false, showWhen: null, ...extra };
}

const single = (options: FieldOption[], buttons: boolean): FieldConfig => ({
  options,
  allowOther: false,
  display: buttons ? "BUTTONS" : "LIST",
});
const multi = (options: FieldOption[]): FieldConfig => ({ options, allowOther: false, minSelect: 0, maxSelect: null });
const shortText = (maxLength: number): FieldConfig => ({ maxLength, format: "NONE", placeholder: null });
const longText = (): FieldConfig => ({ maxLength: 1000, placeholder: null });

/** The one option of NO_LODGING. */
export const NO_LODGING_OPTION = "opt_no_lodging";

/** Option id of the 새가족 option (DEC-070 Follow-up 2026-11-17). */
export const NEWCOMER_OPTION = "opt_newcomer";
export const NEWCOMER_LABEL = "새가족";

/**
 * A listed name's option id. The server hashes with SHA-256; the mock uses FNV-1a, which is enough
 * for the same name to keep the same id.
 */
export function listOptionId(prefix: string, name: string): string {
  let hash = 0x811c9dc5;
  for (const char of new TextEncoder().encode(name)) {
    hash = Math.imul(hash ^ char, 0x01000193) >>> 0;
  }
  return `opt_${prefix}_${hash.toString(16).padStart(8, "0")}`;
}

function cleanNames(names: readonly string[] | undefined): string[] {
  return [...new Set((names ?? []).map((name) => name.trim()).filter((name) => name !== ""))];
}

function affiliation(
  setup: FormSetup,
  add: (
    key: string,
    label: string,
    description: string | null,
    answerType: AnswerType,
    required: boolean,
    config: FieldConfig,
    showWhen: ShowWhen | null,
  ) => void,
  when: (key: string, ...optionIds: string[]) => ShowWhen,
) {
  const { middle, cell } = unitWords(setup);
  const middleNames = setup.middleGroup ? cleanNames(setup.middleGroups) : [];
  const cellNames = setup.cell ? cleanNames(setup.cells) : [];
  const middleIds = middleNames.map((name) => listOptionId("mg", name));
  // #1320: 새가족 is a choice of the setup; a setup saved before it always offered one.
  const newcomer = setup.newcomerOption !== false;
  if (middleNames.length > 0) {
    const options = middleNames.map((name, index) => option(middleIds[index], name));
    let description = `소속 ${josa(middle, "을")} 골라 주세요.`;
    if (newcomer) {
      options.push(option(NEWCOMER_OPTION, NEWCOMER_LABEL));
      description += ` 아직 ${josa(middle, "이")} 없으면 '${NEWCOMER_LABEL}'을 골라 주세요.`;
    }
    add(
      "MIDDLE_GROUP",
      middle,
      description,
      "DROPDOWN",
      true,
      { options },
      null,
    );
  } else if (setup.middleGroup) {
    add("MIDDLE_GROUP", middle, `소속 ${josa(middle, "이")} 있으면 적어 주세요.`, "SHORT_TEXT", false, shortText(50), null);
  }
  if (!setup.cell) return;
  const whenListed = middleIds.length > 0 ? when("MIDDLE_GROUP", ...middleIds) : null;
  if (cellNames.length > 0) {
    const options = cellNames.map((name) => option(listOptionId("cell", name), name));
    let description = `소속 ${josa(cell, "을")} 골라 주세요.`;
    if (middleIds.length === 0 && newcomer) {
      options.push(option(NEWCOMER_OPTION, NEWCOMER_LABEL));
      description += ` 아직 ${josa(cell, "이")} 없으면 '${NEWCOMER_LABEL}'을 골라 주세요.`;
    }
    add("CELL", cell, description, "DROPDOWN", true, { options }, whenListed);
  } else {
    add("CELL", cell, `소속 ${josa(cell, "이")} 있으면 적어 주세요.`, "SHORT_TEXT", false, shortText(50), whenListed);
  }
}

const RETREAT_CONSENT = "적은 정보는 신청 접수와 행사 운영(조 배정, 숙박·식사·이동 준비, 현장 확인)에만 사용해요.";

/** Mock copy of the server's `ConsentWording` (DEC-146): only what this event does. */
export function consentWording(
  eventType: EventType | null,
  setup: FormSetup,
  features: ReadonlySet<EventFeature>,
  group: string,
): string {
  if (eventType === null || eventType === "RETREAT") return RETREAT_CONSENT;
  const { groupBus, worshipShuttle, car, publicTransit, support } = setup.transport;
  const prepared = [
    features.has("rooms") || setup.attendance.noLodging ? "숙박" : "",
    features.has("meals") ? "식사" : "",
    features.has("rides") || groupBus || worshipShuttle || car || publicTransit || support ? "이동" : "",
  ].filter(Boolean);
  const uses = [
    features.has("groups") ? `${group} 배정` : "",
    prepared.length > 0 ? `${prepared.join("·")} 준비` : "",
    "현장 확인",
  ].filter(Boolean);
  return `적은 정보는 신청 접수와 행사 운영(${uses.join(", ")} 등)에만 사용해요.`;
}

export function generatePreset(
  setup: FormSetup,
  start: string,
  end: string,
  idOf: (key: string) => string,
  wording: PresetWording,
  /** The event's 집회 word (#1302). */
  meeting = "집회",
  /** What the 개인정보 동의 says the answers are for (DEC-146). */
  consentUse = RETREAT_CONSENT,
  /** The event's days when some are left out (#1324). */
  dates: readonly string[] | null = null,
): PresetQuestion[] {
  const out: PresetQuestion[] = [];
  const days = dates?.length ?? eventDays(start, end);
  const dayAt = (index: number) => (dates?.[index] ? dayLabel(dates[index], 0) : dayLabel(start, index));
  const second = (setup.version ?? 1) >= 2;
  const attendance = setup.attendance.partial || setup.attendance.worshipOnly;
  const when = (key: string, ...optionIds: string[]): ShowWhen => ({ fieldId: idOf(key), optionIds });
  const add = (
    key: string,
    label: string,
    description: string | null,
    answerType: AnswerType,
    required: boolean,
    config: FieldConfig,
    showWhen: ShowWhen | null,
  ) => out.push({ key, label, description, answerType, required, config, showWhen });

  if (setup.roles) {
    add("ROLE", "구분", null, "SINGLE_CHOICE", true, single([option("opt_participant", "참가자"), option("opt_staff", "교사·스태프")], true), null);
  }
  if (setup.gender) {
    add("GENDER", "성별", null, "SINGLE_CHOICE", true, single([option("opt_female", "여성"), option("opt_male", "남성")], true), null);
  }
  affiliation(setup, add, when);

  if (attendance) {
    add(
      "ATTENDANCE",
      "참석 방식",
      null,
      "SINGLE_CHOICE",
      true,
      single(
        [
          option("opt_full", "전체 참석"),
          option("opt_partial", "부분 참석", { hidden: !setup.attendance.partial }),
          option("opt_worship", `${meeting}만 참석`, { hidden: !setup.attendance.worshipOnly }),
        ],
        true,
      ),
      null,
    );
  }
  const whenPartial = attendance ? when("ATTENDANCE", "opt_partial") : null;
  const range = setup.attendance.mode === "RANGE";
  const byDay = setup.attendance.mode === "DAYS";
  const noNights = dayByDay(setup.attendance.mode);
  // Every slot on the schedule in order: [id, "1월 22일 (금) 저녁", day label, slot word].
  const slots: [string, string, string, string][] = [];
  const columns = setupColumns(setup);
  const worshipKeys = new Set(columns.filter((column) => column.kind === "WORSHIP").map((column) => column.key));
  const isWorship = (id: string) => worshipKeys.has(id.slice(id.indexOf("_", 5) + 1));
  setup.schedule.forEach((day, index) => {
    const group = dayAt(index);
    for (const column of columns) {
      const word = columnWord(column, meeting);
      if (day[column.key]) slots.push([`opt_d${index + 1}_${column.key}`, `${group} ${word}`, group, word]);
    }
  });
  if (setup.attendance.partial && range) {
    // DEC-074: the arrival and departure slots stand for every slot between them.
    if (slots.length > 0) {
      const from = slots.map(([id, label]) => option(id, `${label}부터`));
      const to = slots.map(([id, label]) => option(id, `${label}까지`));
      add(
        "ARRIVAL_SLOT",
        wording.arrivalSlot,
        "도착부터 출발까지의 식사와 프로그램에 모두 참석하는 것으로 신청해요.",
        "SINGLE_CHOICE",
        true,
        single(from, false),
        whenPartial,
      );
      add("DEPARTURE_SLOT", wording.departureSlot, null, "SINGLE_CHOICE", true, single(to, false), whenPartial);
    }
  } else if (setup.attendance.partial && byDay) {
    // #1328: the days a partial attendee comes, in MEALS with day ids that are never slot ids.
    const chosen = setup.schedule.flatMap((_, index) =>
      slots.some(([id]) => id.startsWith(`opt_d${index + 1}_`)) ? [option(`opt_d${index + 1}`, dayAt(index))] : [],
    );
    if (chosen.length > 0) {
      add("MEALS", "참석하는 날짜를 모두 골라 주세요", "고른 날의 일정에는 모두 참석하는 것으로 신청해요.", "MULTI_CHOICE", true, multi(chosen), whenPartial);
    }
  } else if (setup.attendance.partial && !noNights) {
    const dates: FieldConfig = { includeTime: true, min: `${start}T00:00`, max: `${end}T23:59` };
    add("ARRIVAL_AT", wording.arrivalAt, null, "DATE", true, dates, whenPartial);
    add("DEPARTURE_AT", wording.departureAt, null, "DATE", true, { ...dates }, whenPartial);
    if (days > 1) {
      const nights = Array.from({ length: days - 1 }, (_, index) =>
        option(`opt_n${index + 1}`, `${ORDINALS[index] ?? `${index + 1}번째`} 밤 (${dayAt(index)})`),
      );
      add("LODGING", "숙박하는 밤을 모두 골라 주세요", "숙박하지 않으면 비워 두세요.", "MULTI_CHOICE", false, multi(nights), whenPartial);
    }
  }
  // DEC-074 Follow-up 2026-11-17: commuters drop out of every night. SLOTS partial attendees
  // choose nights in LODGING instead.
  const asksNoLodging = setup.attendance.noLodging === true && days > 1 && (range || noNights || !attendance);
  if (asksNoLodging) {
    add(
      "NO_LODGING",
      "숙박",
      "집에서 오가며 참석한다면 체크해 주세요.",
      "MULTI_CHOICE",
      false,
      multi([option(NO_LODGING_OPTION, wording.noLodging)]),
      !attendance ? null : noNights ? when("ATTENDANCE", "opt_full") : when("ATTENDANCE", "opt_full", "opt_partial"),
    );
  }
  const worshipDays: number[] = [];
  const cells = slots.map(([id, , group, word]) => option(id, word, { group }));
  if (attendance && !range && !byDay && cells.length > 0) {
    add(
      "MEALS",
      "참석할 프로그램과 식사를 선택해 주세요",
      noNights ? null : "참석하는 일정에 포함되는 식사와 프로그램을 모두 선택해 주세요. ※ 식사는 실제로 드시지 않아도 참석 일정에 들어 있으면 신청 인원에 포함해요.",
      "MULTI_CHOICE",
      true,
      multi(cells),
      noNights ? whenPartial : when("ATTENDANCE", "opt_partial", "opt_worship"),
    );
  }
  if (setup.attendance.worshipOnly && range && cells.some((cell) => isWorship(cell.optionId))) {
    // DEC-074: worship-only still picks services; meals stay listed but hidden so ids match SLOTS.
    const services = cells.map((cell) => ({ ...cell, hidden: !isWorship(cell.optionId) }));
    add("MEALS", `참석할 ${josa(meeting, "를")} 선택해 주세요`, null, "MULTI_CHOICE", true, multi(services), when("ATTENDANCE", "opt_worship"));
  }
  setup.schedule.forEach((slots, index) => {
    if ([...worshipKeys].some((key) => slots[key])) worshipDays.push(index + 1);
  });
  if (setup.attendance.partial) {
    // 숙박 already asks who does not sleep there, so the note asks only the rest (#1384).
    const partialNote = second && asksNoLodging ? "중간에 나갔다가 다시 온다면 적어 주세요." : wording.partialNote;
    const note = range ? partialNote : null;
    add("PARTIAL_NOTE", "부분 참석과 관련해 운영진에게 알릴 내용이 있나요?", note, "LONG_TEXT", false, longText(), whenPartial);
  }

  const transport = setup.transport;
  if (transport.groupBus || transport.worshipShuttle || transport.car || transport.publicTransit || transport.support) {
    const shuttle = transport.worshipShuttle && attendance && worshipDays.length > 0;
    const forBus = attendance ? when("ATTENDANCE", "opt_full", "opt_partial") : null;
    const forShuttle = attendance ? when("ATTENDANCE", "opt_partial", "opt_worship") : null;
    let busIn = forBus;
    let busOut = forBus;
    let shuttleIn = forShuttle;
    let shuttleOut = forShuttle;
    if (transport.partialByTime && attendance && setup.attendance.partial && slots.length > 0) {
      // #324: a partial attendee rides a church vehicle only when they come or leave with it.
      const first = slots[0][0];
      const last = slots[slots.length - 1][0];
      const anyOf = (...clauses: ShowWhen[]): ShowWhen => ({ anyOf: clauses as Condition[] });
      if (range) {
        const worship = slots.map(([id]) => id).filter(isWorship);
        busIn = anyOf(when("ATTENDANCE", "opt_full"), when("ARRIVAL_SLOT", first));
        busOut = anyOf(when("ATTENDANCE", "opt_full"), when("DEPARTURE_SLOT", last));
        if (worship.length > 0) {
          shuttleIn = anyOf(when("ATTENDANCE", "opt_worship"), when("ARRIVAL_SLOT", ...worship));
          shuttleOut = anyOf(when("ATTENDANCE", "opt_worship"), when("DEPARTURE_SLOT", ...worship));
        }
      } else if (byDay) {
        busIn = anyOf(when("ATTENDANCE", "opt_full"), when("MEALS", first.slice(0, first.indexOf("_", 5))));
        busOut = anyOf(when("ATTENDANCE", "opt_full"), when("MEALS", last.slice(0, last.indexOf("_", 5))));
      } else {
        busIn = anyOf(when("ATTENDANCE", "opt_full"), when("MEALS", first));
        busOut = anyOf(when("ATTENDANCE", "opt_full"), when("MEALS", last));
      }
    }
    // #1385: with only the church's vehicles on offer, someone who does not take one comes on their
    // own; with the group bus alone, someone who cannot take it is not asked.
    const churchOnly =
      second && (transport.groupBus || shuttle) && !transport.car && !transport.publicTransit && !transport.support;
    const busOnly = churchOnly && !shuttle;
    const own = churchOnly ? [option("opt_own", "따로 이동해요")] : [];
    const rounds = (suffix: string) =>
      worshipDays.map((day) => option(`opt_d${day}`, `${dayAt(day - 1)} ${suffix}`));
    add(
      "TRANSPORT_IN",
      wording.transportIn,
      null,
      "SINGLE_CHOICE",
      true,
      single(
        [
          option("opt_group", "단체 이동 차량", { hidden: !transport.groupBus, showWhen: busIn }),
          option("opt_shuttle", `${meeting} 차량`, { hidden: !shuttle, showWhen: shuttleIn }),
          option("opt_car", "자차 (직접 운전)", { hidden: !transport.car }),
          option("opt_ride", "카풀 (다른 사람 차를 타요)", { hidden: !transport.car }),
          option("opt_public", "대중교통", { hidden: !transport.publicTransit }),
          option("opt_support", "이동 지원 요청", { hidden: !transport.support }),
          ...own,
        ],
        false,
      ),
      busOnly ? busIn : null,
    );
    if (shuttle) {
      add(
        "SHUTTLE_IN",
        `가는 ${meeting} 차량은 언제 타세요?`,
        wording.shuttleIn,
        "MULTI_CHOICE",
        true,
        multi(rounds(`${meeting} 전`)),
        when("TRANSPORT_IN", "opt_shuttle"),
      );
    }
    if (transport.car) {
      const offers: ShowWhen = { fieldId: idOf("CARPOOL_OFFER"), equals: true };
      add("CARPOOL_OFFER", "동승자를 태울 수 있나요?", null, "YES_NO", true, { style: "YES_NO", yesLabel: null, noLabel: null }, when("TRANSPORT_IN", "opt_car"));
      add("CARPOOL_SEATS", "몇 명까지 태울 수 있나요?", null, "NUMBER", true, { min: 1, max: 10, unit: "명" }, offers);
      add("CARPOOL_AREA", "어느 동네에서 태울 수 있나요?", null, "SHORT_TEXT", true, shortText(100), offers);
      add("CARPOOL_NOTE", "경유할 수 있는 지역이나 전할 말이 있나요?", null, "LONG_TEXT", false, longText(), offers);
      if (second) add("CARPOOL_PICKUP", "어느 동네에서 타는 게 편하세요?", null, "SHORT_TEXT", true, shortText(100), when("TRANSPORT_IN", "opt_ride"));
    }
    if (transport.support) {
      add("MOBILITY_IN", "갈 때 어느 동네에서 타는 게 편하세요?", SUPPORT_NOTICE, "SHORT_TEXT", true, shortText(100), when("TRANSPORT_IN", "opt_support"));
    }
    if (transport.groupBus || shuttle || transport.publicTransit || transport.support) {
      const asked = busOnly
        ? busOut
        : churchOnly
          ? when("TRANSPORT_IN", "opt_group", "opt_shuttle", "opt_own")
          : second
            ? when("TRANSPORT_IN", "opt_group", "opt_shuttle", "opt_ride", "opt_public", "opt_support")
            : when("TRANSPORT_IN", "opt_group", "opt_shuttle", "opt_public", "opt_support");
      add(
        "TRANSPORT_OUT",
        wording.transportOut,
        null,
        "SINGLE_CHOICE",
        true,
        single(
          [
            option("opt_group", "단체 이동 차량", { hidden: !transport.groupBus, showWhen: busOut }),
            option("opt_shuttle", `${meeting} 차량`, { hidden: !shuttle, showWhen: shuttleOut }),
            ...(second ? [option("opt_ride", "카풀 (다른 사람 차를 타요)", { hidden: !transport.car })] : []),
            option("opt_public", "대중교통", { hidden: !transport.publicTransit }),
            option("opt_support", "이동 지원 요청", { hidden: !transport.support }),
            ...own,
          ],
          false,
        ),
        asked,
      );
      if (shuttle) {
        add(
          "SHUTTLE_OUT",
          `오는 ${meeting} 차량은 언제 타세요?`,
          wording.shuttleOut,
          "MULTI_CHOICE",
          true,
          multi(rounds(`${meeting} 후`)),
          when("TRANSPORT_OUT", "opt_shuttle"),
        );
      }
      if (transport.support) {
        add("MOBILITY_OUT", "올 때 어느 동네에서 내리는 게 편하세요?", SUPPORT_NOTICE, "SHORT_TEXT", true, shortText(100), when("TRANSPORT_OUT", "opt_support"));
      }
    }
  }

  add(
    "CONSENT",
    "개인정보 수집·이용에 동의해요",
    consentUse,
    "YES_NO",
    true,
    { style: "CONSENT", yesLabel: null, noLabel: null },
    null,
  );
  return out;
}
