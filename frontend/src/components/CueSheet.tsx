import { useState } from "react";
import { useParams, useSearchParams } from "react-router";
import { EventScreen } from "./EventScreen";
import { ScheduleShell } from "./EventSchedule";
import { Button } from "./Button";
import { PlusIcon } from "./Icon";
import { cueTimes } from "./cueTimes";
import { useWideTimetable } from "./useWideTimetable";
import "./CueSheet.css";

type Cue = { id: number; title: string; person: string; minutes: number; note: string; startedAt: number | null };
const DAY = Date.parse("2027-02-25T00:00:00+09:00");
const at = (clock: string) => DAY + (Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3))) * 60_000;
const clock = (ms: number) => new Date(ms + 9 * 3_600_000).toISOString().slice(11, 16);
const SEED: Cue[] = [
  { id: 1, title: "여는 찬양", person: "찬양팀", minutes: 25, note: "4곡, 마지막 곡 끝나고 바로 기도", startedAt: null },
  { id: 2, title: "대표 기도", person: "2조 조장", minutes: 5, note: "핀 마이크 1", startedAt: null },
  { id: 3, title: "광고", person: "사회자", minutes: 5, note: "", startedAt: null },
  { id: 4, title: "말씀", person: "강사 목사님", minutes: 40, note: "PPT 있음", startedAt: null },
  { id: 5, title: "결단 찬양", person: "찬양팀", minutes: 10, note: "조명 낮추기", startedAt: null },
  { id: 6, title: "합심 기도", person: "담당 목사님", minutes: 25, note: "반주 계속", startedAt: null },
  { id: 7, title: "축도", person: "담당 목사님", minutes: 5, note: "", startedAt: null },
];

export function CueSheet() {
  const { eventId = "" } = useParams();
  return (
    <EventScreen eventId={eventId}>
      {(event, spaceName) => (
        <ScheduleShell event={event} spaceName={spaceName} title="큐시트" back={`/events/${eventId}/schedule`}>
          <Sheet key={window.location.search} />
        </ScheduleShell>
      )}
    </EventScreen>
  );
}

function Sheet() {
  const [params] = useSearchParams();
  const demo = params.get("demo") ?? "edit";
  const wide = useWideTimetable("(min-width: 768px)");
  const [cues, setCues] = useState<Cue[]>(() =>
    demo === "empty" ? [] : demo === "live" ? SEED.map((cue, i) => ({ ...cue, startedAt: [at("19:32"), at("20:04"), at("20:09"), at("20:15")][i] ?? null })) : SEED,
  );
  const team = params.has("team");
  const live = demo === "live";
  const now = live ? at("20:31") : at("12:00");
  const times = cueTimes(cues, at("19:30"), now);
  const over = Math.round((times.end - at("21:30")) / 60_000);
  const change = (id: number, patch: Partial<Cue>) => setCues((all) => all.map((cue) => (cue.id === id ? { ...cue, ...patch } : cue)));
  const next = cues[times.current + 1];
  return (
    <div className="cue-sheet">
      <div className="cue-sheet__head">
        <div>
          <h2 className="cue-sheet__title">저녁 집회</h2>
          <p className="cue-sheet__when">2월 25일 (목) 19:30–21:30 · 대강당</p>
        </div>
      </div>
      {cues.length === 0 ? (
        <div className="cue-sheet__empty">
          <div className="cue-sheet__chips">
            {["찬양", "기도", "말씀", "광고", "합심 기도", "축도"].map((name) => (
              <button key={name} type="button" className="cue-sheet__chip scene-press scene-press--chip">
                <PlusIcon size={16} />
                {name}
              </button>
            ))}
            <button type="button" className="cue-sheet__chip scene-press scene-press--chip">
              <PlusIcon size={16} />
              직접 입력
            </button>
          </div>
          <Button variant="secondary">다른 집회 순서 복사</Button>
        </div>
      ) : (
        <>
          <ol className="cue-sheet__list">
            <li className="cue-sheet__row cue-sheet__row--labels" aria-hidden="true">
              <span />
              <span>시각</span>
              <span>순서</span>
              <span>담당</span>
              <span>길이</span>
              <span>메모</span>
            </li>
            {cues.map((cue, index) => {
              const row = times.rows[index];
              const editable = wide && !team;
              return (
                <li key={cue.id} className={`cue-sheet__row cue-sheet__row--${row.state}`}>
                  {wide ? (
                    <button type="button" className="cue-sheet__grip" aria-label={`${cue.title} 옮기기`} hidden={!editable || live}>
                      <svg width="10" height="16" viewBox="0 0 10 16" fill="currentColor" aria-hidden="true">
                        {[2, 8, 14].flatMap((y) => [2, 8].map((x) => <circle key={`${x}${y}`} cx={x} cy={y} r="1.4" />))}
                      </svg>
                    </button>
                  ) : null}
                  <span className="cue-sheet__clock">{clock(row.start)}</span>
                  <span className="cue-sheet__name">{editable ? <input className="cue-sheet__cell" value={cue.title} onChange={(e) => change(cue.id, { title: e.target.value })} /> : cue.title}</span>
                  {wide ? <span className="cue-sheet__person">{editable ? <input className="cue-sheet__cell" value={cue.person} onChange={(e) => change(cue.id, { person: e.target.value })} /> : cue.person}</span> : null}
                  <span className="cue-sheet__length">
                    {editable ? <input className="cue-sheet__cell cue-sheet__cell--minutes" inputMode="numeric" value={cue.minutes} data-minutes={cue.id} onChange={(e) => change(cue.id, { minutes: Number(e.target.value) || 0 })} /> : cue.minutes}분
                  </span>
                  {wide ? (
                    <span className="cue-sheet__note">{editable ? <input className="cue-sheet__cell" value={cue.note} onChange={(e) => change(cue.id, { note: e.target.value })} /> : cue.note}</span>
                  ) : (
                    <span className="cue-sheet__under">{[cue.person, cue.note].filter(Boolean).join(" · ")}</span>
                  )}
                </li>
              );
            })}
            {team ? null : (
              <li>
                <button type="button" className="cue-sheet__add">
                  <PlusIcon size={16} />
                  순서 추가
                </button>
              </li>
            )}
          </ol>
          <p className="cue-sheet__end">
            <span>{clock(times.end)} 종료</span>
            {over > 0 ? <span className="cue-sheet__over">{over}분 초과</span> : null}
          </p>
          {live && next && !team ? (
            <div className="cue-sheet__live">
              <span className="cue-sheet__live-copy">
                <span className="cue-sheet__live-label">다음 순서 {clock(times.rows[times.current + 1].start)}</span>
                <span className="cue-sheet__live-name">{next.title}</span>
              </span>
              <Button variant="primary">시작</Button>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
