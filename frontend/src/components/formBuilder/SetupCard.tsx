import { useId, useState, type ReactNode } from "react";
import type { EventFeature } from "../../api/eventFeatures";
import type { EventType } from "../../api/events";
import {
  columnWord,
  setupColumns,
  unitWords,
  type AttendanceMode,
  type FormSetup,
  type SetupColumn,
  type SetupDay,
} from "../../api/forms";
import { Button } from "../Button";
import { sentenceLines } from "../sentenceLines";
import { anyTransport, asksLodging, asksRoles, asksTransport, initialSetup, type SetupScope } from "./setupStart";
import { presetWording, type PresetWording } from "./presetWording";
import { useWords } from "../eventWordsContext";
import { cohortQuestion, josa, sayMeeting } from "../../api/eventWords";
import { eventDays } from "../eventDays";

const DAYS_MAX = 10;
/** Most columns a day table has, as the server allows (#1320). */
const COLUMNS_MAX = 6;
const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];
type TransportKey = Exclude<keyof FormSetup["transport"], "partialByTime">;
const TRANSPORTS: { key: TransportKey; label: string; hint?: string }[] = [
  { key: "groupBus", label: "단체 이동 차량" },
  { key: "worshipShuttle", label: "집회 차량", hint: "부분 참석·집회만 참석자에게, 집회가 있는 날만 물어요." },
  {
    key: "car",
    label: "자차 (카풀)",
    hint: "'자차 (직접 운전)'과 '카풀'을 따로 보여요. 직접 운전하는 사람에게만 동승 가능 여부와 인원, 동네를 물어요.",
  },
  { key: "publicTransit", label: "대중교통" },
  { key: "support", label: "이동 지원 요청", hint: "편한 동네를 묻고, 꼭 맞춰 드리지 못할 수 있다고 안내해요." },
];

const VEHICLE_SHORT: Record<TransportKey, string> = {
  groupBus: "단체 이동 차량",
  worshipShuttle: "집회 차량",
  car: "자차 · 카풀",
  publicTransit: "대중교통",
  support: "이동 지원",
};

/** Days from `start` to `end`, both included. */
function daysBetween(start: string, end: string): number {
  return Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000) + 1;
}

/**
 * Example: `1월 22일 (금)`, the server's wording for a day. `days` are the event days, so on days
 * apart (#1324) the third day of 1월 9·10·17일 is 17일.
 */
function dateLabel(days: readonly string[], index: number): string {
  const last = days[days.length - 1];
  const at = days[index] ?? last;
  const extra = days[index] ? 0 : index - (days.length - 1);
  const date = new Date(Date.parse(`${at}T00:00:00Z`) + extra * 86_400_000);
  return `${date.getUTCMonth() + 1}월 ${date.getUTCDate()}일 (${WEEKDAYS[date.getUTCDay()]})`;
}

function dayLabel(days: readonly string[], index: number): string {
  return `${index + 1}일차 · ${dateLabel(days, index)}`;
}

/** The slots on the schedule in order, with whether each is a worship service. */
function slotKeys(
  start: readonly string[],
  schedule: SetupDay[],
  columns: readonly SetupColumn[],
  meeting: string,
): { label: string; worship: boolean }[] {
  return schedule.flatMap((day, index) =>
    columns
      .filter((column) => day[column.key])
      .map((column) => ({ label: `${dateLabel(start, index)} ${columnWord(column, meeting)}`, worship: column.kind === "WORSHIP" })),
  );
}

/** The slots on the schedule in order, worded like the generated options (`1월 22일 (금) 저녁`). */
function slotLabels(start: readonly string[], schedule: SetupDay[], columns: readonly SetupColumn[], meeting: string): string[] {
  return slotKeys(start, schedule, columns, meeting).map((slot) => slot.label);
}

/** A key for a column the operator adds: random, so a removed column's answers never come back. */
function newColumnKey(columns: readonly SetupColumn[]): string {
  for (;;) {
    const key = `c${Math.random().toString(36).slice(2, 8)}`;
    if (/^c[a-z0-9]{1,11}$/.test(key) && !columns.some((column) => column.key === key)) return key;
  }
}

/** Columns in time order, as the server keeps them. */
function byTime(columns: SetupColumn[]): SetupColumn[] {
  return [...columns].sort((a, b) => a.start.localeCompare(b.start));
}

const MODES: { mode: AttendanceMode; label: string; hint: string }[] = [
  {
    mode: "RANGE",
    label: "도착~출발만 받기",
    hint: "언제 도착하고 언제 출발하는지만 골라요. 그 사이의 식사와 집회는 모두 참석으로 집계해요.",
  },
  {
    mode: "SLOTS",
    label: "칸마다 고르기",
    hint: "참석하는 식사와 집회를 하나씩 골라요. 숙박하는 밤과 도착·출발 시각도 따로 물어요.",
  },
];

/**
 * The setup card (DEC-070). The operator answers what the retreat needs and the server builds
 * the questions, options, and conditions. 또래 is a base question, so its switch saves at once.
 */
export function SetupCard({
  startDate,
  endDate,
  dates,
  eventType,
  features,
  saved,
  cohortOn,
  locked,
  pending,
  error,
  onSave,
  onCohort,
}: {
  startDate: string | null;
  endDate: string | null;
  /** 띄엄띄엄 날짜 (#1324): the event's dates when a day is left out; null or absent is every day. */
  dates?: string[] | null;
  eventType: EventType | null;
  /** The event's features that are on: 숙소 and 차량 decide which sections a kind shows (#1297). */
  features: ReadonlySet<EventFeature>;
  saved: FormSetup | null;
  cohortOn: boolean;
  locked: boolean;
  pending: boolean;
  error: string;
  onSave: (setup: FormSetup) => void;
  onCohort: (on: boolean) => void;
}) {
  const w = useWords();
  const m = (text: string) => sayMeeting(text, w.meeting);
  const eventDayList = startDate && endDate ? eventDays({ startDate, endDate, dates }) : [];
  const days = startDate && endDate ? (dates?.length ?? daysBetween(startDate, endDate)) : 0;
  const usable = days >= 1 && days <= DAYS_MAX;
  const wording = presetWording(eventType);
  const scope: SetupScope = { eventType, features };
  const [draft, setDraft] = useState<FormSetup>(() => initialSetup(saved, usable ? days : 0, scope));
  const [touched, setTouched] = useState(false);
  // A saved setup from the server replaces the draft unless the operator is mid-edit.
  // Every server response carries a new setup object, so compare by content. Saving 또래 or a
  // question must not throw away what the operator is choosing on this card.
  const savedKey = JSON.stringify(saved);
  const [seen, setSeen] = useState(savedKey);
  if (savedKey !== seen) {
    setSeen(savedKey);
    setDraft(initialSetup(saved, usable ? days : 0, scope));
    setTouched(false);
  }
  // A section the kind does not ask stays out, unless this form already has it on: then the
  // operator must still be able to see it and turn it off.
  const lodgingShown = asksLodging(scope) || (draft.attendance.noLodging ?? false);
  const transportShown = asksTransport(scope) || anyTransport(draft.transport);
  const rolesShown = asksRoles(scope, draft);
  const units = unitWords(draft);
  const columns = setupColumns(draft);
  const [editing, setEditing] = useState<string | null>(null);
  const setColumns = (next: SetupColumn[]) => change({ ...draft, columns: byTime(next) });

  if (!usable) {
    return (
      <section className="registration-setup__panel" aria-labelledby="setup-card-title">
        <h3 id="setup-card-title">신청서 설정</h3>
        <p className="registration-setup__note">
          {sentenceLines(
            days > DAYS_MAX
              ? `행사 기간이 ${DAYS_MAX}일을 넘으면 자동 설정을 쓸 수 없어요. 아래에서 질문을 직접 추가해 주세요.`
              : "이 행사에는 날짜가 없어서 자동 설정을 쓸 수 없어요. 위에서 날짜를 넣거나 아래에서 질문을 직접 추가해 주세요.",
          )}
        </p>
      </section>
    );
  }

  const stale =
    saved?.generatedFor !== undefined &&
    (saved.generatedFor.startDate !== startDate ||
      saved.generatedFor.endDate !== endDate ||
      (saved.generatedFor.dates ?? []).join() !== (dates ?? []).join());
  // Once an application is in, the server refuses another mode (DEC-074 §6). A form that never
  // saved a setup has no answers that depend on it.
  const modeFixed = locked && saved !== null;
  const change = (next: FormSetup) => {
    setDraft(next);
    setTouched(true);
  };
  // A hint explains what a choice adds, so it shows only while the choice is on (#498).
  const check = (label: string, checked: boolean, onChange: (next: boolean) => void, hint?: string, disabled = false) => (
    <label className="setup-card__check">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
      <span>
        {label}
        {hint && checked ? <small>{sentenceLines(hint)}</small> : null}
      </span>
    </label>
  );

  return (
    <section className="registration-setup__panel" aria-labelledby="setup-card-title">
      <div className="registration-setup__heading">
        <h3 id="setup-card-title">신청서 설정</h3>
        <span>{saved ? "설정을 바꾸면 질문도 자동으로 바꿔요" : "고르면 질문을 자동으로 만들어요"}</span>
      </div>
      {stale ? (
        <p className="registration-setup__alert" role="status">
          {sentenceLines("행사 날짜가 바뀌었어요. 아래 표를 확인하고 다시 저장해 주세요.")}
        </p>
      ) : null}
      {locked ? (
        <p className="registration-setup__note">
          {sentenceLines("신청을 받은 뒤에도 묶음을 켜고 끌 수 있어요. 받은 답은 지우지 않고, 끈 질문과 보기만 숨겨요.")}
        </p>
      ) : null}

      <fieldset className="setup-card__group">
        <legend>받을 기본정보</legend>
        <div className="setup-card__checks">
          {check("이름", true, () => undefined, undefined, true)}
          {check("전화", true, () => undefined, undefined, true)}
          {check(w.cohort, cohortOn, onCohort, w.keys.cohort === "COHORT" ? "출생연도 뒤 두 자리 (예: 94)" : cohortQuestion(w.keys.cohort).config.placeholder)}
          {rolesShown
            ? check(
                "참가자·교사 구분",
                draft.roles ?? false,
                (roles) => change({ ...draft, roles }),
                undefined,
                // Applications were given with 구분, and the 보호자 questions point at it (#1303).
                modeFixed && saved?.roles === true,
              )
            : null}
          {check("성별", draft.gender, (gender) => change({ ...draft, gender }))}
          {check("소속", draft.middleGroup || draft.cell, (on) => change({ ...draft, middleGroup: on, cell: on && draft.cell }))}
        </div>
        {draft.middleGroup ? (
          <UnitList
            word={units.middle}
            onWord={(middleGroupWord) => change({ ...draft, middleGroupWord })}
            names={draft.middleGroups}
            onChange={(middleGroups) => change({ ...draft, middleGroups })}
          />
        ) : null}
        {draft.cell ? (
          <UnitList
            word={units.cell}
            onWord={(cellWord) => change({ ...draft, cellWord })}
            names={draft.cells}
            onChange={(cells) => change({ ...draft, cells })}
            onRemove={draft.middleGroup ? () => change({ ...draft, cell: false }) : undefined}
          />
        ) : draft.middleGroup ? (
          <Button type="button" variant="tertiary" size={32} className="setup-card__add" onClick={() => change({ ...draft, cell: true })}>
            + 아래 단위
          </Button>
        ) : null}
        {listed(draft) ? (
          <div className="setup-card__checks setup-card__unit-newcomer">
            {check(
              "목록 끝에 '새가족' 붙이기",
              draft.newcomerOption !== false,
              (newcomerOption) => change({ ...draft, newcomerOption }),
              newcomerNote(draft),
            )}
          </div>
        ) : null}
      </fieldset>

      <fieldset className="setup-card__group">
        <legend>참석 방식</legend>
        <div className="setup-card__checks">
          {check("전체 참석", true, () => undefined, undefined, true)}
          {check(
            "부분 참석 받기",
            draft.attendance.partial,
            (partial) => change({ ...draft, attendance: { ...draft.attendance, partial } }),
            draft.attendance.mode === "RANGE"
              ? "도착 칸과 출발 칸을 이어서 물어요."
              : m("도착·출발 시각, 숙박하는 밤, 참석할 식사·집회를 이어서 물어요."),
          )}
          {check(
            m("집회만 받기"),
            draft.attendance.worshipOnly,
            (worshipOnly) => change({ ...draft, attendance: { ...draft.attendance, worshipOnly } }),
            m(draft.attendance.mode === "RANGE" ? "참석할 집회만 물어요." : "참석할 식사·집회만 물어요."),
          )}
        </div>
        {draft.attendance.partial ? (
          <ModePicker
            mode={draft.attendance.mode}
            slots={slotLabels(eventDayList, draft.schedule, columns, w.meeting)}
            wording={wording}
            fixed={modeFixed}
            onChange={(mode) => change({ ...draft, attendance: { ...draft.attendance, mode } })}
          />
        ) : null}
        {!draft.attendance.partial && !draft.attendance.worshipOnly ? (
          <p className="registration-setup__note">둘 다 끄면 참석 방식을 묻지 않고 모두 전체 참석으로 받아요.</p>
        ) : null}
        {lodgingShown &&
        draft.schedule.length > 1 &&
        (draft.attendance.mode === "RANGE" || (!draft.attendance.partial && !draft.attendance.worshipOnly)) ? (
          <div className="setup-card__checks">
            {check(
              "통근자 숙박 제외 받기",
              draft.attendance.noLodging ?? false,
              (noLodging) => change({ ...draft, attendance: { ...draft.attendance, noLodging } }),
              `전체·부분 참석자에게 '${wording.noLodging}' 체크를 보여요. 체크한 사람은 숙박 인원에서 모두 제외해요.`,
            )}
          </div>
        ) : null}
      </fieldset>

      <fieldset className="setup-card__group">
        <legend>{m("일차별 식사·집회")}</legend>
        <GroupHelp label={m("일차별 식사·집회")}>
          {sentenceLines(m("실제로 있는 칸만 체크해 주세요. 부분 참석·집회만 참석자가 이 중에서 골라요. 전체 참석자는 모두 참석으로 집계해요."))}
        </GroupHelp>
        <table className="setup-card__table">
          <thead>
            <tr>
              <th scope="col">일차</th>
              {columns.map((column) => (
                <th key={column.key} scope="col">
                  <button
                    type="button"
                    className="setup-card__column"
                    aria-expanded={editing === column.key}
                    aria-label={`${columnWord(column, w.meeting)} 칸 고치기`}
                    onClick={() => setEditing((current) => (current === column.key ? null : column.key))}
                  >
                    {columnWord(column, w.meeting)}
                  </button>
                </th>
              ))}
              {columns.length < COLUMNS_MAX ? (
                <th scope="col">
                  <button
                    type="button"
                    className="setup-card__column setup-card__column--add"
                    aria-label="칸 추가"
                    onClick={() => {
                      const column: SetupColumn = { key: newColumnKey(columns), label: "새 칸", kind: "MEAL", start: "15:00" };
                      setColumns([...columns, column]);
                      setEditing(column.key);
                    }}
                  >
                    +
                  </button>
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {draft.schedule.map((day, index) => (
              <tr key={index}>
                <th scope="row">{dayLabel(eventDayList, index)}</th>
                {columns.map((column) => (
                  <td key={column.key}>
                    <input
                      type="checkbox"
                      aria-label={`${index + 1}일차 ${columnWord(column, w.meeting)}`}
                      checked={day[column.key] === true}
                      onChange={(event) =>
                        change({
                          ...draft,
                          schedule: draft.schedule.map((item, at) =>
                            at === index ? { ...item, [column.key]: event.target.checked } : item,
                          ),
                        })
                      }
                    />
                  </td>
                ))}
                {columns.length < COLUMNS_MAX ? <td /> : null}
              </tr>
            ))}
          </tbody>
        </table>
        {editing !== null && columns.some((column) => column.key === editing) ? (
          <ColumnEditor
            column={columns.find((column) => column.key === editing)!}
            meeting={w.meeting}
            removable={columns.length > 1}
            onChange={(next) => setColumns(columns.map((column) => (column.key === next.key ? next : column)))}
            onRemove={() => {
              setEditing(null);
              change({
                ...draft,
                columns: columns.filter((column) => column.key !== editing),
                schedule: draft.schedule.map((day) => Object.fromEntries(Object.entries(day).filter(([key]) => key !== editing))),
              });
            }}
            onClose={() => setEditing(null)}
          />
        ) : null}
      </fieldset>

      {transportShown ? (
        <fieldset className="setup-card__group">
          <legend>운영하는 이동 수단</legend>
          <GroupHelp label="운영하는 이동 수단">
            {sentenceLines("가는 길과 오는 길을 따로 물어요. 자차로 가는 사람에게는 오는 길을 묻지 않아요. 출발 장소와 시간은 자동으로 만든 질문의 설명에 적어 주세요.")}
          </GroupHelp>
          <div className="setup-card__checks">
            {TRANSPORTS.map((item) => (
              <span key={item.key}>
                {check(
                  m(item.label),
                  draft.transport[item.key],
                  (on) => change({ ...draft, transport: { ...draft.transport, [item.key]: on } }),
                  item.hint ? m(item.hint) : undefined,
                )}
              </span>
            ))}
          </div>
          <VehicleTiming
            setup={draft}
            slots={slotKeys(eventDayList, draft.schedule, columns, w.meeting)}
            fixed={modeFixed}
            onChange={(partialByTime) => change({ ...draft, transport: { ...draft.transport, partialByTime } })}
          />
        </fieldset>
      ) : null}

      {error ? (
        <p className="registration-setup__alert" role="alert">
          {sentenceLines(error)}
        </p>
      ) : null}
      <Button
        type="button"
        variant="primary"
        size={40}
        loading={pending}
        disabled={Boolean(saved) && !touched && !stale}
        onClick={() => onSave(draft)}
      >
        {saved ? "설정 저장" : "질문 만들기"}
      </Button>
    </section>
  );
}

/**
 * How partial attendees answer (DEC-074), with a small sample of what they see. New element: the
 * design has no frame for it, so it reuses the card's radio rows and the participant choice chips.
 */
function ModePicker({
  mode,
  slots,
  wording,
  fixed,
  onChange,
}: {
  mode: AttendanceMode;
  slots: string[];
  wording: PresetWording;
  fixed: boolean;
  onChange: (mode: AttendanceMode) => void;
}) {
  const w = useWords();
  const m = (text: string) => sayMeeting(text, w.meeting);
  const first = slots[0];
  const last = slots.at(-1);
  return (
    <fieldset className="setup-card__mode">
      <legend>부분 참석을 받는 방식</legend>
      <div className="setup-card__checks setup-card__checks--column">
        {MODES.map((item) => (
          <label key={item.mode} className="setup-card__check">
            <input
              type="radio"
              name="attendance-mode"
              value={item.mode}
              checked={mode === item.mode}
              disabled={fixed}
              onChange={() => onChange(item.mode)}
            />
            <span>
              {item.label}
              {mode === item.mode ? <small>{sentenceLines(m(item.hint))}</small> : null}
            </span>
          </label>
        ))}
      </div>
      {fixed ? (
        <p className="registration-setup__note">
          {sentenceLines("신청이 들어온 신청서라 방식을 바꿀 수 없어요. 이미 받은 답과 같은 방식으로 집계해야 해요.")}
        </p>
      ) : null}
      {mode === "RANGE" ? (
        <p className="registration-setup__note">{sentenceLines("중간에 나갔다가 다시 오는 경우는 따로 챙겨 주세요. 부분 참석 메모에 적도록 안내해요.")}</p>
      ) : null}
      {first && last ? (
        <div className="setup-card__sample" aria-label="참가자에게 보이는 모습">
          <p className="setup-card__sample-title">참가자에게 이렇게 보여요</p>
          {mode === "RANGE" ? (
            <>
              <p>{wording.arrivalSlot}</p>
              <span className="setup-card__sample-chip">{first}부터</span>
              <p>{wording.departureSlot}</p>
              <span className="setup-card__sample-chip">{last}까지</span>
            </>
          ) : (
            <>
              <p>참석할 프로그램과 식사를 선택해 주세요</p>
              <div className="setup-card__sample-chips">
                {slots.slice(0, 4).map((slot) => (
                  <span key={slot} className="setup-card__sample-chip">
                    {slot}
                  </span>
                ))}
                {slots.length > 4 ? <span className="setup-card__sample-more">외 {slots.length - 4}칸</span> : null}
              </div>
            </>
          )}
        </div>
      ) : null}
    </fieldset>
  );
}

/**
 * `transport.partialByTime` (#324). New element: no Figma frame was found for it, so it reuses the
 * card's check row and the mode picker's sample box.
 */
function VehicleTiming({
  setup,
  slots,
  fixed,
  onChange,
}: {
  setup: FormSetup;
  slots: { label: string; worship: boolean }[];
  fixed: boolean;
  onChange: (on: boolean) => void;
}) {
  const w = useWords();
  const m = (text: string) => sayMeeting(text, w.meeting);
  const partial = setup.attendance.partial;
  const range = setup.attendance.mode === "RANGE";
  const on = setup.transport.partialByTime;
  const shuttle = setup.transport.worshipShuttle && slots.some((slot) => slot.worship);
  const hint = m(range
    ? "첫 일정부터 오는 사람에게만 가는 단체 이동 차량을, 마지막 일정까지 있는 사람에게만 오는 단체 이동 차량을 보여 줘요. 집회 차량은 집회 시간에 오가는 사람에게만 보여 줘요."
    : "첫 칸을 고른 사람에게만 가는 단체 이동 차량을, 마지막 칸을 고른 사람에게만 오는 단체 이동 차량을 보여 줘요.");
  // What a partial attendee arriving at a slot would see on the way there.
  const offered = (index: number) =>
    TRANSPORTS.filter((item) => {
      if (!setup.transport[item.key]) return false;
      if (item.key === "groupBus") return !on || index === 0;
      if (item.key === "worshipShuttle") return shuttle && (!on || !range || slots[index].worship);
      return true;
    }).map((item) => m(VEHICLE_SHORT[item.key]));
  const middle = slots.findIndex((slot, index) => index > 0 && !slot.worship);
  const samples = [0, middle].filter((index) => index >= 0);
  return (
    <div className="setup-card__mode">
      <label className="setup-card__check">
        <input
          type="checkbox"
          checked={partial && on}
          disabled={!partial || fixed}
          onChange={(event) => onChange(event.target.checked)}
        />
        <span>
          부분 참석자는 도착·출발 시점에 맞는 차량만 보여 주기
          {!partial ? <small>부분 참석을 받을 때만 쓸 수 있어요.</small> : on ? <small>{sentenceLines(hint)}</small> : null}
        </span>
      </label>
      {fixed && partial ? (
        <p className="registration-setup__note">
          신청이 들어온 신청서라 이 설정을 바꿀 수 없어요.
          {on ? m(" 켜 둔 동안에는 부분 참석 받기와 첫·마지막·집회 칸도 바꿀 수 없어요.") : null}
        </p>
      ) : null}
      {partial && range && slots.length > 1 && samples.length > 0 ? (
        <div className="setup-card__sample" aria-label="부분 참석자에게 보이는 가는 길 보기">
          <p className="setup-card__sample-title">부분 참석자의 가는 길 보기</p>
          {samples.map((index) => (
            <div key={index}>
              <p>{slots[index].label}부터 오면</p>
              <div className="setup-card__sample-chips">
                {offered(index).map((label) => (
                  <span key={label} className="setup-card__sample-chip">
                    {label}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** True when a 소속 list has names: only then can 새가족 join it (#1320). */
function listed(setup: FormSetup): boolean {
  return (
    (setup.middleGroup && setup.middleGroups.some((name) => name.trim() !== "")) ||
    (setup.cell && setup.cells.some((name) => name.trim() !== ""))
  );
}

/** What choosing 새가족 does, matching the server's rule (DEC-070 Follow-up 2026-11-17, #1320). */
function newcomerNote(setup: FormSetup): string {
  const { cell } = unitWords(setup);
  const middle = setup.middleGroup && setup.middleGroups.some((name) => name.trim() !== "");
  return middle && setup.cell ? `고르면 새가족으로 분류하고 ${josa(cell, "은")} 묻지 않아요.` : "고르면 새가족으로 분류해요.";
}

/**
 * One unit of 소속 (#1320): its name, whether people type it or choose it from a list, and the list.
 * New element: no Figma frame has it, so it reuses the name list, the card's radio rows and a text
 * input in the list's look.
 */
function UnitList({
  word,
  onWord,
  names,
  onChange,
  onRemove,
}: {
  word: string;
  onWord: (word: string) => void;
  names: string[];
  onChange: (names: string[]) => void;
  onRemove?: () => void;
}) {
  // An empty list is a free answer, as it always was; 목록에서 고르기 opens the list to fill.
  const [choosing, setChoosing] = useState(names.length > 0);
  const listing = choosing || names.length > 0;
  const name = useId();
  return (
    <div className="setup-card__unit">
      <div className="setup-card__unit-head">
        <label className="setup-card__field">
          <span>단위 이름</span>
          <input type="text" value={word} maxLength={20} placeholder="예: 목장" onChange={(event) => onWord(event.target.value)} />
        </label>
        {onRemove ? (
          <Button type="button" variant="tertiary" size={32} onClick={onRemove}>
            빼기
          </Button>
        ) : null}
      </div>
      <div className="setup-card__checks setup-card__unit-way" role="radiogroup" aria-label={`${word || "소속"} 받는 방식`}>
        <label className="setup-card__check">
          <input
            type="radio"
            name={name}
            checked={!listing}
            onChange={() => {
              setChoosing(false);
              onChange([]);
            }}
          />
          <span>직접 적기</span>
        </label>
        <label className="setup-card__check">
          <input type="radio" name={name} checked={listing} onChange={() => setChoosing(true)} />
          <span>목록에서 고르기</span>
        </label>
      </div>
      {listing ? <NameList label={`${word || "소속"} 목록`} names={names} examples={[`1${word}`, `2${word}`]} onChange={onChange} /> : null}
    </div>
  );
}

/**
 * Name, kind and time of one day-table column (#1320). New element: no Figma frame has it, so it
 * reuses the card's fields and radio rows under the table.
 */
function ColumnEditor({
  column,
  meeting,
  removable,
  onChange,
  onRemove,
  onClose,
}: {
  column: SetupColumn;
  meeting: string;
  removable: boolean;
  onChange: (column: SetupColumn) => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const usual = column.key === "breakfast" || column.key === "lunch" || column.key === "dinner" || column.key === "worship";
  const word = columnWord(column, meeting);
  const usualWord = columnWord({ ...column, label: null }, meeting);
  return (
    <div className="setup-card__column-editor" role="group" aria-label={`${word} 칸`}>
      <label className="setup-card__field">
        <span>칸 이름</span>
        <input
          type="text"
          value={column.label ?? word}
          maxLength={20}
          autoFocus
          onChange={(event) => {
            const text = event.target.value;
            // The usual word stays unset, so it follows the event's word for 집회.
            onChange({ ...column, label: usual && (text.trim() === "" || text.trim() === usualWord) ? null : text });
          }}
        />
      </label>
      <label className="setup-card__field">
        <span>시각</span>
        <input type="time" value={column.start} required onChange={(event) => event.target.value && onChange({ ...column, start: event.target.value })} />
      </label>
      {usual ? null : (
        <div className="setup-card__checks" role="radiogroup" aria-label="칸 종류">
          {(["MEAL", "WORSHIP"] as const).map((kind) => (
            <label key={kind} className="setup-card__check">
              <input type="radio" name={`column-kind-${column.key}`} checked={column.kind === kind} onChange={() => onChange({ ...column, kind })} />
              <span>{kind === "MEAL" ? "식사" : meeting}</span>
            </label>
          ))}
        </div>
      )}
      <div className="setup-card__column-actions">
        {removable ? (
          <Button type="button" variant="tertiary" size={32} onClick={onRemove}>
            칸 빼기
          </Button>
        ) : null}
        <Button type="button" variant="secondary" size={32} onClick={onClose}>
          완료
        </Button>
      </div>
    </div>
  );
}

/** One name per line. Blank lines are kept while typing; the server drops them. */
function NameList({
  label,
  names,
  examples,
  onChange,
}: {
  label: string;
  names: string[];
  examples: [string, string];
  onChange: (names: string[]) => void;
}) {
  return (
    <label className="setup-card__names">
      <span>{label}</span>
      <textarea
        rows={4}
        value={names.join("\n")}
        placeholder={`한 줄에 하나씩 적어 주세요\n예) ${examples[0]}\n${examples[1]}`}
        onChange={(event) => onChange(event.target.value === "" ? [] : event.target.value.split("\n"))}
      />
      <small>{sentenceLines("목록이 있으면 참가자가 목록에서 골라요. 신청이 들어온 뒤에도 이름을 추가하거나 뺄 수 있지만, 비워 둔 목록을 새로 채우거나 다 지울 수는 없어요.")}</small>
    </label>
  );
}

/**
 * A group's background notes, folded under a small 설명 button (#498, 제안 #8). The settings
 * themselves stay open; only the always-on explanation waits until it is asked for.
 */
function GroupHelp({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="setup-card__help">
      <Button
        type="button"
        variant="tertiary"
        size={32}
        className="setup-card__help-toggle"
        aria-expanded={open}
        aria-controls={id}
        aria-label={`${label} 설명`}
        onClick={() => setOpen((current) => !current)}
      >
        설명
      </Button>
      <p id={id} className="registration-setup__note" hidden={!open}>
        {children}
      </p>
    </div>
  );
}
