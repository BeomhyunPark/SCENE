import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { isApiError } from "../../api/errors";
import { eventKind, wordsToSend } from "../../api/eventKinds";
import { budgetFromManWon, budgetInvalid, manWonText, type OverviewDraft } from "../../api/eventOverview";
import { EVENT_TYPE_OPTIONS } from "../../api/eventTypes";
import type { EventType } from "../../api/events";
import { queryKeys } from "../../api/queryKeys";
import { AiPendingRow } from "../AiPendingRow";
import { Button } from "../Button";
import { DateField } from "../EventCreate";
import { EventOverviewFields } from "../EventOverviewFields";
import { SegmentedControl, type SegmentedOption } from "../SegmentedControl";
import { Select } from "../Select";
import { ZonePicker } from "../ZonePicker";
import { rangeDays } from "../eventDays";
import { DEFAULT_TIME_ZONE } from "../eventTimeZone";
import { startsDaily } from "../fieldState";
import { ImportRows } from "../formBuilder/FormImport";
import { importRows, rowOn } from "../formBuilder/importedForm";
import { koreaDate } from "../participant/groupStatusView";
import { sentenceLines } from "../sentenceLines";
import { NOT_STARTED, createFromPlan, type PlanPart, type PlanProgress } from "./planCreate";
import {
  comingStart,
  dayWords,
  nameFor,
  planDays,
  planForm,
  rowTime,
  sameWeekdays,
  scheduleItem,
  shiftDay,
  taskDue,
  type PlanRead,
} from "./planDraft";
import type { PlanPage } from "./planPages";

type Tab = "info" | "schedule" | "tasks" | "form";
type Fields = { name: string; type: EventType; start: string; end: string; place: string; zone: string; overview: OverviewDraft };
type Wrong = "name" | "period" | "budget";

const NONE: ReadonlySet<string> = new Set();
const READING = "기획서를 읽는 중이에요";
const PART_WORDS: Record<PlanPart, string> = {
  event: "행사를 만드는 중이에요",
  schedule: "일정을 넣는 중이에요",
  tasks: "할 일을 넣는 중이에요",
  form: "신청서를 만드는 중이에요",
};
const PART_FAILED: Record<PlanPart, string> = {
  event: "저장하지 못했어요. 다시 시도해 주세요.",
  schedule: "행사는 만들었는데 일정을 넣지 못했어요.",
  tasks: "행사는 만들었는데 할 일을 다 넣지 못했어요.",
  form: "행사는 만들었는데 신청서를 다 만들지 못했어요.",
};

/** The plan on the left, what was read of it on the right (DEC-191). Nothing is saved before 행사 만들기. */
export function PlanReview({
  spaceId,
  source,
  read,
  reading,
  note,
  onAgain,
  onPlanLimit,
}: {
  spaceId: string;
  source: { pages: PlanPage[] } | { text: string };
  read: PlanRead;
  reading: boolean;
  note: string;
  onAgain: () => void;
  onPlanLimit: (limit: number) => void;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [today] = useState(() => koreaDate(Date.now()));
  const [openedAt] = useState(() => Date.now());
  /** Only what the operator changed; the rest follows what was read. */
  const [edited, setEdited] = useState<Partial<Fields>>({});
  const [off, setOff] = useState(NONE);
  const [formOff, setFormOff] = useState(NONE);
  const [times, setTimes] = useState<Readonly<Record<number, string>>>({});
  const [chosenTab, setTab] = useState<Tab | null>(null);
  const [looked, setLooked] = useState<number | null>(null);
  const [sourceOpen, setSourceOpen] = useState(false);
  const [wrong, setWrong] = useState<ReadonlySet<Wrong>>(new Set());
  const [part, setPart] = useState<PlanPart | null>(null);
  const [failed, setFailed] = useState("");
  const [progress, setProgress] = useState<PlanProgress>(NOT_STARTED);
  const body = useRef<HTMLDivElement>(null);

  const { info, rows, tasks, form } = read;
  const start = edited.start ?? comingStart(info, today);
  const end = edited.end ?? (start ? shiftDay(start, planDays(read) - 1) : "");
  const name = edited.name ?? nameFor(info, start);
  const type = edited.type ?? info?.eventType ?? "OTHER";
  const place = edited.place ?? info?.place ?? "";
  const zone = edited.zone ?? DEFAULT_TIME_ZONE;
  const overview = edited.overview ?? { purpose: info?.purpose ?? "", audience: info?.audience ?? "", budget: manWonText(info?.budgetWon ?? null) };
  const guess = sameWeekdays(info, today);
  const { abroad } = eventKind(type);

  const dates = rangeDays(start, end);
  const lastDay = start ? dates.length : Infinity;
  const timeOf = (index: number) => rowTime(rows[index]!, index, times);
  const rowIn = (index: number) => !off.has(`s${index}`) && timeOf(index) !== null && rows[index]!.day <= lastDay;
  const taskIn = (index: number) => !off.has(`t${index}`);
  const days = [...new Set(rows.map((row) => row.day))].sort((left, right) => left - right);

  // Before a date is chosen the questions are those of the plan's own days.
  const asked = useMemo(() => {
    if (!form) return null;
    const { form: questions, words } = planForm(form, type);
    const from = start || guess || today;
    const event = { eventType: type, startDate: from, endDate: end || shiftDay(from, planDays(read) - 1), words };
    return { questions, words, rows: importRows(questions, event) };
  }, [form, type, start, end, guess, today, read]);
  const askedOn = asked?.rows.filter((row) => rowOn(row, asked.rows, formOff)).length ?? 0;

  // While it is read the screen goes along, until the operator opens a tab.
  const following: Tab = !reading ? "info" : read.questions > 0 || form ? "form" : tasks.length > 0 ? "tasks" : rows.length > 0 ? "schedule" : "info";
  const tab = chosenTab ?? following;
  const pages = "pages" in source ? source.pages : [];
  const firstPage = { info: 1, schedule: rows.find((row) => row.page)?.page, tasks: tasks.find((task) => task.page)?.page, form: form?.page }[tab];
  const lastRead = tab === "schedule" ? rows.findLast((row) => row.page)?.page : tab === "tasks" ? tasks.findLast((task) => task.page)?.page : null;
  const page = Math.min(looked ?? (reading ? lastRead : null) ?? firstPage ?? 1, Math.max(1, pages.length));

  const follows = reading && chosenTab === null;
  useEffect(() => {
    if (follows && body.current) body.current.scrollTop = body.current.scrollHeight;
  }, [follows, rows.length, tasks.length, read.questions]);

  const options: SegmentedOption<Tab>[] = [
    { value: "info", label: "행사 정보" },
    ...(rows.length > 0 || reading ? [{ value: "schedule" as const, label: counted("일정", rows.filter((_, index) => rowIn(index)).length, reading) }] : []),
    ...(tasks.length > 0 || reading ? [{ value: "tasks" as const, label: counted("할 일", tasks.filter((_, index) => taskIn(index)).length, reading) }] : []),
    ...(form || reading ? [{ value: "form" as const, label: counted("신청서", form ? askedOn : read.questions, reading) }] : []),
  ];

  const made = progress.event;
  const locked = part !== null || made !== null;

  function edit(change: Partial<Fields>) {
    setEdited((current) => ({ ...current, ...change }));
    setWrong(new Set());
  }

  function toggle(key: string) {
    const next = new Set(off);
    if (!next.delete(key)) next.add(key);
    setOff(next);
  }

  function open(next: Tab) {
    setTab(next);
    setLooked(null);
  }

  async function create() {
    const missing = new Set<Wrong>();
    if (!name.trim()) missing.add("name");
    if (dates.length === 0) missing.add("period");
    if (budgetInvalid(overview.budget)) missing.add("budget");
    setWrong(missing);
    if (missing.size > 0) {
      open("info");
      return;
    }
    setFailed("");
    let at: PlanPart = "event";
    try {
      const event = await createFromPlan(
        spaceId,
        {
          event: {
            name: name.trim(),
            startDate: start,
            endDate: end,
            place: place.trim() || undefined,
            eventType: type,
            checkInDaily: startsDaily(type) || undefined,
            words: wordsToSend(asked?.words ?? eventKind(type).words),
            timeZone: abroad && zone !== DEFAULT_TIME_ZONE ? zone : undefined,
          },
          overview: { purpose: overview.purpose.trim() || null, audience: overview.audience.trim() || null, budgetWon: budgetFromManWon(overview.budget) },
          schedule: rows.flatMap((row, index) => (rowIn(index) ? [scheduleItem(row, timeOf(index)!)] : [])),
          tasks: tasks.flatMap((task, index) => {
            const dueDate = taskDue(task, start, today);
            return taskIn(index) ? [{ title: task.title, ...(task.note ? { description: task.note } : {}), ...(dueDate ? { dueDate } : {}) }] : [];
          }),
          form: asked ? { read: asked.questions, off: formOff } : null,
        },
        progress,
        setProgress,
        (next) => {
          at = next;
          setPart(next);
        },
      );
      queryClient.setQueryData(queryKeys.event(event.eventId), event);
      await queryClient.invalidateQueries({ queryKey: ["spaces", spaceId, "events"] });
      navigate(`/events/${event.eventId}`);
      // From the foot of a long list on a phone.
      window.scrollTo({ top: 0, behavior: "instant" });
    } catch (error) {
      setPart(null);
      if (isApiError(error, "PLAN_LIMIT_REACHED")) {
        const { limit } = error.extensions;
        onPlanLimit(typeof limit === "number" ? limit : 0);
      } else if (at === "event" && (isApiError(error, "FORBIDDEN") || isApiError(error, "NOT_A_MEMBER"))) {
        setFailed("행사는 조직 관리자만 만들 수 있어요.");
      } else setFailed(PART_FAILED[at]);
    }
  }

  return (
    <section className={`event-plan__review${sourceOpen ? " event-plan__review--source" : ""}`} aria-label="읽은 기획서">
      <aside className="event-plan__source" aria-label="기획서">
        <button type="button" className="event-plan__link event-plan__source-back scene-press scene-press--text" onClick={() => setSourceOpen(false)}>
          돌아가기
        </button>
        <div className={`event-plan__sheet${reading ? " event-plan__sheet--reading" : ""}`}>
          {"text" in source ? <p className="event-plan__sheet-text">{source.text}</p> : <img src={pages[page - 1]?.sourceUrl} alt={`기획서 ${page}쪽`} />}
        </div>
        {pages.length > 1 ? (
          <div className="event-plan__strip" role="group" aria-label="쪽">
            {pages.map((item, index) => (
              <button
                key={item.key}
                type="button"
                className="event-plan__strip-page scene-press"
                aria-pressed={page === index + 1}
                aria-label={`${index + 1}쪽`}
                onClick={() => setLooked(index + 1)}
              >
                <img data-photo src={item.sourceUrl} alt="" />
              </button>
            ))}
          </div>
        ) : null}
      </aside>
      <div className="event-plan__result">
        <div className="event-plan__tabs">
          <SegmentedControl<Tab> label="읽은 내용" value={tab} onChange={open} options={options} />
          <button type="button" className="event-plan__link event-plan__source-open scene-press scene-press--text" onClick={() => setSourceOpen(true)}>
            기획서 보기
          </button>
        </div>
        <div className="event-plan__body" ref={body}>
          <fieldset className="event-plan__fields" disabled={locked} aria-busy={reading || undefined}>
            {tab === "info" ? (
              <div className="event-plan__info">
                <div className="event-create__field">
                  <label className="event-create__label" htmlFor="plan-name">
                    행사명
                  </label>
                  <span className="event-create__control">
                    <input id="plan-name" value={name} aria-invalid={wrong.has("name")} onChange={(event) => edit({ name: event.target.value })} />
                  </span>
                  {wrong.has("name") ? (
                    <p className="event-create__error" role="alert">
                      행사명을 입력해 주세요.
                    </p>
                  ) : null}
                </div>
                <div className="event-create__dates">
                  <div className="event-create__field">
                    <label className="event-create__label" id="plan-type-label" htmlFor="plan-type">
                      행사 유형
                    </label>
                    <span className="event-create__control">
                      <Select
                        id="plan-type"
                        aria-labelledby="plan-type-label"
                        className="event-create__select"
                        value={type}
                        options={EVENT_TYPE_OPTIONS}
                        disabled={locked}
                        onChange={(next) => edit({ type: next as EventType })}
                      />
                    </span>
                  </div>
                  <div className="event-create__field">
                    <label className="event-create__label" htmlFor="plan-place">
                      장소
                    </label>
                    <span className="event-create__control">
                      <input id="plan-place" value={place} onChange={(event) => edit({ place: event.target.value })} />
                    </span>
                  </div>
                </div>
                <div className="event-create__dates">
                  <DateField
                    label="시작일"
                    id="plan-start"
                    value={start}
                    // The last day goes along: the plan has as many days on other dates.
                    onChange={(next) => edit({ start: next, end: undefined })}
                  />
                  <DateField label="종료일" id="plan-end" value={end} min={start} onChange={(next) => (next >= start ? edit({ end: next }) : undefined)} />
                </div>
                {!start && guess ? (
                  <button type="button" className="event-plan__guess scene-press" onClick={() => edit({ start: guess, end: undefined })}>
                    {`${guess.slice(0, 4)}년 ${dayWords(guess, "short")}`}
                    {planDays(read) > 1 ? ` ~ ${dayWords(shiftDay(guess, planDays(read) - 1), "short")}` : ""}
                  </button>
                ) : null}
                {wrong.has("period") ? (
                  <p className="event-create__error" role="alert">
                    기간을 넣어 주세요.
                  </p>
                ) : null}
                {abroad ? (
                  <div className="event-create__field">
                    <label className="event-create__label" id="plan-zone-label" htmlFor="plan-zone">
                      시간대
                    </label>
                    <span className="event-create__control">
                      <ZonePicker
                        id="plan-zone"
                        aria-labelledby="plan-zone-label"
                        value={zone}
                        atMs={start ? Date.parse(`${start}T12:00:00Z`) : openedAt}
                        disabled={locked}
                        onChange={(next) => edit({ zone: next })}
                      />
                    </span>
                  </div>
                ) : null}
                <EventOverviewFields idPrefix="plan-overview" value={overview} budgetInvalid={wrong.has("budget")} onChange={(next) => edit({ overview: next })} />
              </div>
            ) : null}
            {tab === "schedule" ? (
              <>
                {days.map((day) => (
                  <section key={day} className="event-plan__day">
                    <h3>
                      {day}일차{start && day <= lastDay ? <span>{dayWords(dates[day - 1]!, "long")}</span> : null}
                    </h3>
                    <ul className="event-plan__rows">
                      {rows.map((row, index) =>
                        row.day === day ? (
                          <Row
                            key={index}
                            title={row.title}
                            sub={[row.place, row.note].filter(Boolean).join(" · ")}
                            on={rowIn(index)}
                            disabled={timeOf(index) === null || day > lastDay}
                            onToggle={() => toggle(`s${index}`)}
                            onLook={() => (reading || !row.page ? undefined : setLooked(row.page))}
                            lead={
                              row.startTime ?? (
                                <input
                                  type="time"
                                  className="event-plan__time-input"
                                  aria-label={`${row.title} 시작 시각`}
                                  value={times[index] ?? ""}
                                  onChange={(event) => setTimes((current) => ({ ...current, [index]: event.target.value }))}
                                />
                              )
                            }
                          />
                        ) : null,
                      )}
                    </ul>
                  </section>
                ))}
                {reading ? <Pending /> : null}
              </>
            ) : null}
            {tab === "tasks" ? (
              <>
                {tasks.length > 0 ? (
                  <ul className="event-plan__rows">
                    {tasks.map((task, index) => (
                      <Row
                        key={index}
                        title={task.title}
                        sub={task.note ?? ""}
                        on={taskIn(index)}
                        onToggle={() => toggle(`t${index}`)}
                        onLook={() => (reading || !task.page ? undefined : setLooked(task.page))}
                        tail={dueWords(task.daysBefore, start, taskDue(task, start, today))}
                      />
                    ))}
                  </ul>
                ) : null}
                {reading ? <Pending /> : null}
              </>
            ) : null}
            {tab === "form" ? (
              asked ? (
                <ImportRows rows={asked.rows} notice={asked.questions.notice} off={formOff} onOff={setFormOff} disabled={locked} />
              ) : (
                <Pending />
              )
            ) : null}
            {tab === "info" && reading && !info ? <Pending /> : null}
          </fieldset>
        </div>
        {failed || note ? (
          <p className="event-create__error event-plan__failed" role="alert">
            {sentenceLines(failed || note)}
          </p>
        ) : null}
        <div className="event-create__actions event-plan__actions">
          {made && part === null ? (
            <Button type="button" variant="secondary" size={40} className="event-create__back" onClick={() => navigate(`/events/${made.eventId}`)}>
              행사로 가기
            </Button>
          ) : (
            <Button type="button" variant="secondary" size={40} className="event-create__back" disabled={part !== null} onClick={onAgain}>
              {reading ? "그만 읽기" : "다시 넣기"}
            </Button>
          )}
          {part ? (
            <span className="event-plan__making" role="status">
              {PART_WORDS[part]}
            </span>
          ) : null}
          <Button type="button" variant="primary" size={40} loading={part !== null} disabled={reading || part !== null} onClick={() => void create()}>
            {made ? "다시 시도" : "행사 만들기"}
          </Button>
        </div>
      </div>
    </section>
  );
}

function counted(word: string, count: number, reading: boolean): string {
  return reading && count === 0 ? word : `${word} ${count}`;
}

/** "1월 19일쯤", or how long before the event while its date is open. */
function dueWords(daysBefore: number | null, start: string, due: string | null): string {
  if (due) return `${dayWords(due, null)}쯤`;
  if (start || daysBefore === null) return "미정";
  return daysBefore === 0 ? "당일" : daysBefore > 0 ? `${daysBefore}일 전` : `${-daysBefore}일 뒤`;
}

function Pending() {
  return (
    <ul className="event-plan__rows event-plan__rows--pending">
      <AiPendingRow label={READING} />
    </ul>
  );
}

function Row({
  title,
  sub,
  on,
  disabled = false,
  onToggle,
  onLook,
  lead,
  tail,
}: {
  title: string;
  sub: string;
  on: boolean;
  disabled?: boolean;
  onToggle: () => void;
  onLook: () => void;
  lead?: React.ReactNode;
  tail?: string;
}) {
  return (
    <li>
      <label className={`event-plan__row${on ? "" : " event-plan__row--off"}`} onPointerEnter={onLook}>
        <input type="checkbox" checked={on} disabled={disabled} onChange={onToggle} />
        {lead ? <span className="event-plan__time">{lead}</span> : null}
        <span className="event-plan__words">
          <span className="event-plan__row-title">{title}</span>
          {sub ? <span className="event-plan__row-sub">{sub}</span> : null}
        </span>
        {tail ? <span className="event-plan__tail">{tail}</span> : null}
      </label>
    </li>
  );
}
