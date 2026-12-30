import { useEffect, useRef, useState } from "react";
import { EVENT_TYPE_OPTIONS } from "../../api/eventTypes";
import { EMPTY_DRAFT, type OverviewDraft } from "../../api/eventOverview";
import { AiButton } from "../AiButton";
import { AiPendingRow } from "../AiPendingRow";
import { Button } from "../Button";
import { DateField } from "../EventCreate";
import { EventOverviewFields } from "../EventOverviewFields";
import { SegmentedControl } from "../SegmentedControl";
import { Select } from "../Select";
import { PLAN_FILE, PLAN_FORM, PLAN_INFO, PLAN_PAGES, PLAN_SCHEDULE, PLAN_TASKS } from "../../mocks/fixtures/eventPlan";
import "./EventPlan.css";

/*
 * 시안 (DEC-191). Nothing here calls the server yet: the file, its pages and what was read are fixtures,
 * so the screens can be looked at and pressed before the feature is built.
 */
type Tab = "info" | "schedule" | "tasks" | "form";
const PAGES = Array.from({ length: PLAN_PAGES }, (_, index) => index + 1);
const DAY = 86_400_000;

function shift(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
}

function words(date: string, weekday: "long" | "short" | null): string {
  const at = new Date(`${date}T00:00:00Z`);
  const day = weekday ? new Intl.DateTimeFormat("ko-KR", { weekday, timeZone: "UTC" }).format(at) : "";
  const text = `${at.getUTCMonth() + 1}월 ${at.getUTCDate()}일`;
  return weekday === "long" ? `${text} ${day}` : weekday === "short" ? `${text}(${day})` : text;
}

function PageIcon() {
  return (
    <svg className="event-plan__page-icon" width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
      <path d="M7 3.5h9.5L22 9v15.5H7z M16.5 3.5V9H22 M10.5 14h8 M10.5 18h8" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function PlanEntry({ onOpen }: { onOpen: () => void }) {
  return (
    <button type="button" className="event-plan__entry scene-press scene-press--card" onClick={onOpen}>
      <PageIcon />
      <span className="event-plan__entry-words">
        <span className="event-plan__entry-title">기획서로 만들기</span>
        <span className="event-plan__entry-sub">PDF나 사진으로</span>
      </span>
      <span className="scene-sparkle event-plan__spark" aria-hidden="true" />
    </button>
  );
}

export function EventPlan({ onBack }: { onBack: () => void }) {
  const [chosen, setChosen] = useState(false);
  const [gone, setGone] = useState<number[]>([]);
  const [stage, setStage] = useState<"input" | "reading" | "review">("input");
  const file = useRef<HTMLInputElement>(null);
  const pages = PAGES.filter((page) => !gone.includes(page));
  if (stage !== "input") return <Review reading={stage === "reading"} onRead={() => setStage("review")} onAgain={() => setStage("input")} />;
  return (
    <section className="event-create__form event-plan__input" aria-label="기획서로 만들기">
      <h2 className="event-create__title">기획서로 만들기</h2>
      <input
        ref={file}
        type="file"
        accept="application/pdf,image/*"
        multiple
        hidden
        onChange={(event) => {
          if (event.target.files?.length) setChosen(true);
        }}
      />
      {chosen ? (
        <>
          <div className="event-plan__file">
            <span className="event-plan__file-name">{PLAN_FILE}</span>
            <Button type="button" variant="secondary" size={32} onClick={() => file.current?.click()}>
              파일 더 넣기
            </Button>
          </div>
          <ul className="event-plan__pages" aria-label="기획서 쪽">
            {pages.map((page) => (
              <li key={page}>
                <button type="button" className="event-plan__page scene-press" aria-label={`${page}쪽 크게 보기`}>
                  <img src={`/plan-sample/masked-${page}.png`} alt={`${page}쪽`} />
                </button>
                <button type="button" className="event-plan__page-off scene-press" aria-label={`${page}쪽 빼기`} onClick={() => setGone([...gone, page])}>
                  ×
                </button>
              </li>
            ))}
          </ul>
          <p className="event-plan__masked">이름 6개와 연락처 4개를 가렸어요.</p>
        </>
      ) : (
        <div className="event-plan__drop">
          <PageIcon />
          <span className="event-plan__drop-words">PDF나 사진</span>
          <Button type="button" variant="primary" size={40} onClick={() => file.current?.click()}>
            파일 고르기
          </Button>
          <button type="button" className="event-plan__link scene-press scene-press--text">
            글로 붙여넣기
          </button>
        </div>
      )}
      <div className="event-create__actions event-plan__actions">
        <Button type="button" variant="secondary" size={40} className="event-create__back" onClick={onBack}>
          이전
        </Button>
        {chosen ? (
          <>
            <span className="event-plan__credit">이번 달 AI 크레딧 2,340 남음</span>
            <AiButton type="button" variant="primary" size={40} onClick={() => setStage("reading")}>
              AI로 기획서 읽기
            </AiButton>
          </>
        ) : null}
      </div>
    </section>
  );
}

function Review({ reading, onRead, onAgain }: { reading: boolean; onRead: () => void; onAgain: () => void }) {
  const [tab, setTab] = useState<Tab>(reading ? "schedule" : "info");
  const [page, setPage] = useState(1);
  const [seen, setSeen] = useState(false);
  const [name, setName] = useState(PLAN_INFO.name);
  const [type, setType] = useState(PLAN_INFO.type);
  const [start, setStart] = useState("");
  const [place, setPlace] = useState(PLAN_INFO.place);
  const [overview, setOverview] = useState<OverviewDraft>({ ...EMPTY_DRAFT, purpose: PLAN_INFO.purpose, audience: PLAN_INFO.audience, budget: PLAN_INFO.budget });
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const [count, setCount] = useState(reading ? 0 : 99);

  useEffect(() => {
    if (!reading) return;
    const step = window.setInterval(() => setCount((current) => current + 1), 140);
    const done = window.setTimeout(() => {
      onRead();
      setTab("info");
      setPage(1);
    }, 140 * (PLAN_SCHEDULE.length + 6));
    return () => {
      window.clearInterval(step);
      window.clearTimeout(done);
    };
    // The parent's callback is new on every render; only the start of reading matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reading]);

  const end = start ? shift(start, PLAN_INFO.days - 1) : "";
  /** The same weekdays a year on: 52 weeks. */
  const guess = shift(PLAN_INFO.start, 364);
  const rows = PLAN_SCHEDULE.slice(0, reading ? count : undefined);
  const open = (next: Tab, at: number) => {
    setTab(next);
    setPage(at);
  };
  const toggle = (key: string) => {
    const next = new Set(off);
    if (!next.delete(key)) next.add(key);
    setOff(next);
  };
  const on = (prefix: string, total: number) => total - [...off].filter((key) => key.startsWith(prefix)).length;
  const pick = (next: string) => {
    setStart(next);
    if (next) setName((current) => current.replace(PLAN_INFO.start.slice(0, 4), next.slice(0, 4)));
  };
  const check = (key: string, title: string, sub: string | undefined, at: number, extra: { lead?: string; tail?: string; chip?: string; fixed?: boolean } = {}) => (
    <li key={key}>
      <label className={`event-plan__row${off.has(key) ? " event-plan__row--off" : ""}`} onPointerEnter={() => setPage(at)}>
        <input type="checkbox" checked={!off.has(key)} disabled={extra.fixed} onChange={() => toggle(key)} />
        {extra.lead ? <span className="event-plan__time">{extra.lead}</span> : null}
        <span className="event-plan__words">
          <span className="event-plan__row-title">{title}</span>
          {sub ? <span className="event-plan__row-sub">{sub}</span> : null}
        </span>
        {extra.tail ? <span className="event-plan__tail">{extra.tail}</span> : null}
        {extra.chip ? <span className="event-plan__chip">{extra.chip}</span> : null}
      </label>
    </li>
  );
  return (
    <section className={`event-plan__review${seen ? " event-plan__review--source" : ""}`} aria-label="읽은 기획서">
      <aside className="event-plan__source" aria-label="기획서">
        <button type="button" className="event-plan__link event-plan__source-back scene-press scene-press--text" onClick={() => setSeen(false)}>
          돌아가기
        </button>
        <div className={`event-plan__sheet${reading ? " event-plan__sheet--reading" : ""}`}>
          <img src={`/plan-sample/page-${reading ? 2 : page}.png`} alt={`기획서 ${page}쪽`} />
        </div>
        <div className="event-plan__strip" role="group" aria-label="쪽">
          {PAGES.map((at) => (
            <button key={at} type="button" className="event-plan__strip-page scene-press" aria-pressed={(reading ? 2 : page) === at} aria-label={`${at}쪽`} onClick={() => setPage(at)}>
              <img src={`/plan-sample/page-${at}.png`} alt="" />
            </button>
          ))}
        </div>
      </aside>
      <div className="event-plan__result">
        <div className="event-plan__tabs">
          <SegmentedControl<Tab>
            label="읽은 내용"
            value={tab}
            onChange={(next) => open(next, { info: 1, schedule: 2, tasks: 3, form: 4 }[next])}
            options={[
              { value: "info", label: "행사 정보" },
              { value: "schedule", label: `일정 ${reading ? rows.length : on("s", PLAN_SCHEDULE.length)}` },
              { value: "tasks", label: reading ? "할 일" : `할 일 ${on("t", PLAN_TASKS.length)}` },
              { value: "form", label: reading ? "신청서" : `신청서 ${on("q", PLAN_FORM.length) - (off.has("q0") ? 0 : 1)}` },
            ]}
          />
          <button type="button" className="event-plan__link event-plan__source-open scene-press scene-press--text" onClick={() => setSeen(true)}>
            기획서 보기
          </button>
        </div>
        <div className="event-plan__body">
          {tab === "info" ? (
            <div className="event-plan__info">
              <div className="event-create__field">
                <label className="event-create__label" htmlFor="plan-name">
                  행사명
                </label>
                <span className="event-create__control">
                  <input id="plan-name" value={name} onChange={(event) => setName(event.target.value)} />
                </span>
              </div>
              <div className="event-create__dates">
                <div className="event-create__field">
                  <label className="event-create__label" id="plan-type-label" htmlFor="plan-type">
                    행사 유형
                  </label>
                  <span className="event-create__control">
                    <Select id="plan-type" aria-labelledby="plan-type-label" className="event-create__select" value={type} options={EVENT_TYPE_OPTIONS} onChange={setType} />
                  </span>
                </div>
                <div className="event-create__field">
                  <label className="event-create__label" htmlFor="plan-place">
                    장소
                  </label>
                  <span className="event-create__control">
                    <input id="plan-place" value={place} onChange={(event) => setPlace(event.target.value)} />
                  </span>
                </div>
              </div>
              <div className="event-create__dates">
                <DateField label="시작일" id="plan-start" value={start} onChange={pick} />
                <DateField label="종료일" id="plan-end" value={end} min={start} onChange={() => undefined} />
              </div>
              {start ? null : (
                <button type="button" className="event-plan__guess scene-press" onClick={() => pick(guess)}>
                  {`${guess.slice(0, 4)}년 ${words(guess, "short")} ~ ${words(shift(guess, PLAN_INFO.days - 1), "short")}`}
                </button>
              )}
              <EventOverviewFields idPrefix="plan-overview" value={overview} onChange={setOverview} />
            </div>
          ) : null}
          {tab === "schedule"
            ? [1, 2, 3].map((day) => {
                const items = rows.filter((row) => row.day === day);
                if (items.length === 0) return null;
                return (
                  <section key={day} className="event-plan__day">
                    <h3>
                      {day}일차{start ? <span>{words(shift(start, day - 1), "long")}</span> : null}
                    </h3>
                    <ul className="event-plan__rows">
                      {items.map((row) => check(`s${row.day}${row.start}`, row.title, row.sub, row.page, { lead: row.start }))}
                      {reading && row25(rows.length, day) ? <AiPendingRow label="기획서를 읽는 중이에요" /> : null}
                    </ul>
                  </section>
                );
              })
            : null}
          {tab === "tasks" ? (
            <ul className="event-plan__rows">
              {PLAN_TASKS.map((task, index) =>
                check(`t${index}`, task.title, task.sub, task.page, { tail: start ? `${words(shift(start, -task.before), null)}쯤` : `${task.before}일 전` }),
              )}
            </ul>
          ) : null}
          {tab === "form" ? (
            <ul className="event-plan__rows">{PLAN_FORM.map((item, index) => check(`q${index}`, item.title, item.sub, item.page, { chip: item.chip, fixed: item.fixed }))}</ul>
          ) : null}
        </div>
        <div className="event-create__actions event-plan__actions">
          <Button type="button" variant="secondary" size={40} className="event-create__back" disabled={reading} onClick={onAgain}>
            다시 넣기
          </Button>
          <Button type="button" variant="primary" size={40} disabled={reading || !start} onClick={() => undefined}>
            행사 만들기
          </Button>
        </div>
      </div>
    </section>
  );
}

/** Whether the next row still to come belongs to this day. */
function row25(shown: number, day: number): boolean {
  const next = PLAN_SCHEDULE[shown];
  return next ? next.day === day || PLAN_SCHEDULE[shown - 1]?.day === day : day === 3;
}
