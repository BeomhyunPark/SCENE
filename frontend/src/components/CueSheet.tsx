import { useEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import { CUE_MINUTES_MAX, CUE_NOTE_MAX, CUE_PERSON_MAX, CUE_TITLE_MAX, CUES_MAX, getCueSheet, newCue, type Cue } from "../api/cueSheet";
import type { EventDetail } from "../api/events";
import { reloadQuery } from "../api/queryClient";
import { queryKeys } from "../api/queryKeys";
import type { ScheduleBoard, ScheduleItem } from "../api/schedule";
import { Button } from "./Button";
import { ButtonLink } from "./ButtonLink";
import { ConfirmDialog, DialogAction } from "./ConfirmDialog";
import { cueTimes, leftText, reordered } from "./cueTimes";
import { EventScreen } from "./EventScreen";
import { ScheduleShell } from "./EventSchedule";
import { useSay } from "./eventWordsContext";
import { ChevronDownIcon, ChevronUpIcon, CloseIcon, PlusIcon } from "./Icon";
import { IconButton } from "./IconButton";
import { RetryButton } from "./RetryButton";
import { itemTime, useScheduleBoard, useScheduleWrite, writeBlocked } from "./scheduleAccess";
import { sentenceLines } from "./sentenceLines";
import { clockOf, minutesOf, zonedClock } from "./timetable";
import { useCueSheet } from "./useCueSheet";
import { useWideTimetable } from "./useWideTimetable";
import "./EventGroups.css";
import "./EventSchedule.css";
import "./CueSheet.css";

/** One tap adds a usual part of a 집회 with a length to start from. */
const USUAL: [string, number][] = [
  ["찬양", 20],
  ["기도", 5],
  ["말씀", 40],
  ["광고", 5],
  ["합심 기도", 20],
  ["축도", 5],
];

const MINUTE = 60_000;
/** 시작 is offered from an hour before the item until two hours after it should be over. */
const EARLY_MS = 60 * MINUTE;
const AFTER_MS = 120 * MINUTE;
const CLOCK_MS = 5_000;

/**
 * 집회 큐시트 (DEC-177): `/events/{eventId}/schedule/{itemId}/cues`. The order inside one 집회 with who does
 * it, how long and a note. The start comes from the timetable and every other clock from the lengths, so
 * nothing is typed twice. On a wide screen the cells are edited in place; on a phone a row opens a sheet.
 * While it runs, one person presses 다음 and every open sheet follows (`useCueSheet` polls). A team the item is
 * shared with reads the same screen without the controls.
 */
export function CueSheet() {
  const { eventId = "", itemId = "" } = useParams();
  return (
    <EventScreen eventId={eventId}>{(event, spaceName) => <CueSheetFrame event={event} spaceName={spaceName} itemId={itemId} />}</EventScreen>
  );
}

function CueSheetFrame({ event, spaceName, itemId }: { event: EventDetail; spaceName?: string; itemId: string }) {
  const board = useScheduleBoard(event.eventId);
  const item = board.data?.items.find((entry) => entry.itemId === itemId);
  const back = `/events/${event.eventId}/schedule`;
  let body: ReactNode;
  if (board.data && item) {
    body = <Sheet key={itemId} eventId={event.eventId} board={board.data} item={item} />;
  } else if (board.data) {
    body = (
      <div className="event-schedule__empty">
        <p>이 일정을 찾을 수 없어요.</p>
        <Link className="event-schedule__link scene-press scene-press--text" to={back}>
          일정표로 돌아가기
        </Link>
      </div>
    );
  } else if (board.isError) {
    body = <LoadFailure onRetry={() => reloadQuery(board)} />;
  } else {
    body = <p className="event-groups__muted">큐시트를 불러오는 중이에요.</p>;
  }
  return (
    <ScheduleShell event={event} spaceName={spaceName} title="큐시트" back={item ? `${back}?day=${item.day}` : back}>
      {body}
    </ScheduleShell>
  );
}

function LoadFailure({ onRetry }: { onRetry: () => unknown }) {
  return (
    <div className="event-groups__inline-error">
      <p>큐시트를 불러오지 못했어요.</p>
      <RetryButton onClick={onRetry}>다시 시도</RetryButton>
    </div>
  );
}

function Sheet({ eventId, board, item }: { eventId: string; board: ScheduleBoard; item: ScheduleItem }) {
  const wide = useWideTimetable("(min-width: 768px)");
  const { mayWrite, pending } = useScheduleWrite(eventId);
  const editable = !pending && writeBlocked(board, mayWrite, pending) === null;
  // An event without dates has no real start; the clocks still count from the item's own time.
  const dated = item.startsAt !== null;
  const start = item.startsAt ? Date.parse(item.startsAt) : Date.UTC(2000, 0, 1, 0, minutesOf(item.startTime));
  const zone = !dated ? "UTC" : item.koreaTime ? "Asia/Seoul" : board.timeZone;
  const clock = (at: number) => clockOf(zonedClock(at, zone).minute);

  const [running, setRunning] = useState(false);
  const { query, cues, change, editing, moveTo, moving, error, unsaved, retry } = useCueSheet(eventId, item.itemId, running);
  // The clock moves every few seconds; a cue started since then has not run for less than nothing.
  const now = Math.max(useClock(query.data?.clockOffset ?? 0), ...cues.map((cue) => cue.startedAt ?? 0));
  const times = cueTimes(cues, start, now);
  const current = times.current >= 0 ? cues[times.current] : undefined;
  const on = current !== undefined && times.rows[times.current].state === "now";
  const length = cues.reduce((sum, cue) => sum + cue.minutes, 0) * MINUTE;
  const near = dated && now >= start - EARLY_MS && now <= start + length + AFTER_MS;
  if (running !== (on || near)) setRunning(on || near);

  const over = item.endsAt ? Math.floor((times.end - Date.parse(item.endsAt)) / MINUTE) : 0;
  const [opened, setOpened] = useState<string | null>(null);
  // On a phone a new cue is written in the dialog and joins the list when it is saved.
  const [fresh, setFresh] = useState<Cue | null>(null);
  // Chips stay under the list while a new sheet is being filled in, until the screen is left.
  const [starting, setStarting] = useState(false);
  if (query.data && !starting && editable && cues.length === 0) setStarting(true);

  if (!query.data) {
    return query.isError ? <LoadFailure onRetry={() => reloadQuery(query)} /> : <p className="event-groups__muted">큐시트를 불러오는 중이에요.</p>;
  }

  const full = cues.length >= CUES_MAX;
  function add(title: string, minutes: number) {
    const cue = newCue(title, minutes);
    if (title === "" && !wide) return setFresh(cue);
    change((list) => [...list, cue]);
    if (title === "") setOpened(cue.cueId);
  }
  function remove(cueId: string) {
    change((list) => list.filter((cue) => cue.cueId !== cueId));
    // The button went with its row, so no blur says that the list was left.
    editing(false);
  }
  function closeDialog() {
    setOpened(null);
    setFresh(null);
  }
  const dialogCue = wide ? undefined : (fresh ?? cues.find((cue) => cue.cueId === opened));

  return (
    <div className="cue-sheet">
      <div className="cue-sheet__head">
        <div>
          <h2 className="cue-sheet__title">{item.title}</h2>
          <p className="cue-sheet__when">
            {[`${board.days.find((entry) => entry.day === item.day)?.dayLabel ?? ""} ${itemTime(item)}`.trim(), item.place].filter(Boolean).join(" · ")}
          </p>
        </div>
        <div className="cue-sheet__side">
          {on && times.late > 0 ? <span className="cue-sheet__delay">{times.late}분 늦음</span> : null}
          {/* 집회장 큰 화면 (DEC-186): its own window, for the projector. */}
          {wide && dated ? (
            <ButtonLink variant="secondary" size={40} to={`/events/${eventId}/schedule/${item.itemId}/screen`} target="_blank" rel="noopener">
              큰 화면
            </ButtonLink>
          ) : null}
        </div>
      </div>
      {error ? (
        <div className="event-groups__notice event-groups__notice--error" role="alert">
          {sentenceLines(error)}
          {unsaved ? (
            <RetryButton size={32} onClick={retry}>
              다시 시도
            </RetryButton>
          ) : null}
        </div>
      ) : null}
      {cues.length > 0 ? (
        <CueList
          cues={cues}
          clocks={times.rows.map((row) => ({ clock: clock(row.start), state: row.state }))}
          wide={wide}
          editable={editable}
          focusId={wide ? opened : null}
          onEditing={editing}
          onChange={(cueId, patch) => change((list) => list.map((cue) => (cue.cueId === cueId ? { ...cue, ...patch } : cue)))}
          onRemove={remove}
          onMove={(cueId, index) => change((list) => reordered(list, cueId, index))}
          onOpen={setOpened}
          onAdd={editable && !starting && !full ? () => add("", 5) : undefined}
        />
      ) : editable ? null : (
        <p className="event-groups__muted">아직 순서가 없어요.</p>
      )}
      {cues.length > 0 ? (
        <p className="cue-sheet__end">
          <span>{clock(times.end)} 종료</span>
          {over > 0 ? <span className="cue-sheet__over">{over}분 초과</span> : null}
        </p>
      ) : null}
      {editable && starting && !full ? (
        <Starter board={board} item={item} empty={cues.length === 0} onAdd={add} onCopy={(copied) => change(() => copied)} />
      ) : null}
      <LiveBar cues={cues} index={on ? times.current : -1} left={times.left} nextClock={(index) => clock(times.rows[index].start)} offered={near && !current} editable={editable && !unsaved} busy={moving} onMove={moveTo} />
      {dialogCue ? (
        <CueDialog
          key={dialogCue.cueId}
          cue={dialogCue}
          index={fresh ? cues.length : cues.indexOf(dialogCue)}
          count={fresh ? cues.length + 1 : cues.length}
          onClose={closeDialog}
          onRemove={
            fresh
              ? undefined
              : () => {
                  remove(dialogCue.cueId);
                  closeDialog();
                }
          }
          onDone={(next, index) => {
            change((list) => reordered(fresh ? [...list, next] : list.map((cue) => (cue.cueId === next.cueId ? next : cue)), next.cueId, index));
            closeDialog();
          }}
        />
      ) : null}
    </div>
  );
}

/** The server's clock, a few seconds fine, so the count is right within a moment. */
function useClock(offset: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), CLOCK_MS);
    return () => window.clearInterval(timer);
  }, []);
  return now + offset;
}

type Clock = { clock: string; state: "past" | "now" | "ahead" };

function CueList({
  cues,
  clocks,
  wide,
  editable,
  focusId,
  onEditing,
  onChange,
  onRemove,
  onMove,
  onOpen,
  onAdd,
}: {
  cues: readonly Cue[];
  clocks: Clock[];
  wide: boolean;
  editable: boolean;
  /** A row just added on a wide screen: its name takes the focus. */
  focusId: string | null;
  onEditing: (on: boolean) => void;
  onChange: (cueId: string, patch: Partial<Cue>) => void;
  onRemove: (cueId: string) => void;
  onMove: (cueId: string, index: number) => void;
  onOpen: (cueId: string) => void;
  onAdd?: () => void;
}) {
  const list = useRef<HTMLOListElement>(null);
  const [held, setHeld] = useState<string | null>(null);

  // Followed on the window: moving the row in the list takes the pointer away from the grip.
  useEffect(() => {
    if (!held) return;
    const cueId = held;
    function drag(event: PointerEvent) {
      if (!list.current) return;
      const others = [...list.current.querySelectorAll<HTMLElement>("[data-cue]")].filter((row) => row.dataset.cue !== cueId);
      const index = others.filter((row) => {
        const box = row.getBoundingClientRect();
        return box.top + box.height / 2 < event.clientY;
      }).length;
      if (index !== cues.findIndex((cue) => cue.cueId === cueId)) onMove(cueId, index);
    }
    const drop = () => setHeld(null);
    window.addEventListener("pointermove", drag);
    window.addEventListener("pointerup", drop);
    window.addEventListener("pointercancel", drop);
    return () => {
      window.removeEventListener("pointermove", drag);
      window.removeEventListener("pointerup", drop);
      window.removeEventListener("pointercancel", drop);
    };
  });

  function leave(event: FocusEvent<HTMLElement>) {
    if (!event.currentTarget.contains(event.relatedTarget)) onEditing(false);
  }

  return (
    <div className="cue-sheet__box" onFocus={() => onEditing(true)} onBlur={leave}>
      {wide ? (
        <div className="cue-sheet__row cue-sheet__row--labels" aria-hidden="true">
          <span />
          <span>시각</span>
          <span>순서</span>
          <span>담당</span>
          <span>길이</span>
          <span>메모</span>
        </div>
      ) : null}
      <ol ref={list} className="cue-sheet__list" aria-label="순서">
        {cues.map((cue, index) => {
          const { clock, state } = clocks[index];
          const className = `cue-sheet__row cue-sheet__row--${state}${held === cue.cueId ? " cue-sheet__row--held" : ""}`;
          const name = cue.title || "새 순서";
          if (!wide) {
            const inner = (
              <>
                <span className="cue-sheet__clock">{clock}</span>
                <span className="cue-sheet__name">{cue.title}</span>
                <span className="cue-sheet__length">{cue.minutes}분</span>
                {cue.person || cue.note ? <span className="cue-sheet__under">{[cue.person, cue.note].filter(Boolean).join(" · ")}</span> : null}
              </>
            );
            return (
              <li key={cue.cueId} data-cue={cue.cueId} aria-current={state === "now" ? "step" : undefined}>
                {editable ? (
                  <button type="button" className={`${className} cue-sheet__open scene-press scene-press--row`} onClick={() => onOpen(cue.cueId)}>
                    {inner}
                  </button>
                ) : (
                  <div className={className}>{inner}</div>
                )}
              </li>
            );
          }
          return (
            <li key={cue.cueId} data-cue={cue.cueId} className={className} aria-current={state === "now" ? "step" : undefined}>
              {editable ? (
                <button
                  type="button"
                  className="cue-sheet__grip"
                  aria-label={`${name} 옮기기`}
                  onPointerDown={(event) => {
                    if (event.button === 0) setHeld(cue.cueId);
                  }}
                  onKeyDown={(event: KeyboardEvent) => {
                    const step = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
                    if (step === 0) return;
                    event.preventDefault();
                    onMove(cue.cueId, index + step);
                  }}
                >
                  <svg width="10" height="16" viewBox="0 0 10 16" fill="currentColor" aria-hidden="true">
                    {[2, 8, 14].flatMap((y) => [2, 8].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.4" />))}
                  </svg>
                </button>
              ) : (
                <span />
              )}
              <span className="cue-sheet__clock">{clock}</span>
              {editable ? (
                <>
                  <span className="cue-sheet__name">
                    <input
                      className="cue-sheet__cell"
                      aria-label={`${name} 이름`}
                      placeholder="순서"
                      maxLength={CUE_TITLE_MAX}
                      value={cue.title}
                      ref={focusId === cue.cueId ? focusOnce : undefined}
                      onChange={(event) => onChange(cue.cueId, { title: event.target.value })}
                    />
                  </span>
                  <span className="cue-sheet__person">
                    <input
                      className="cue-sheet__cell"
                      aria-label={`${name} 담당`}
                      maxLength={CUE_PERSON_MAX}
                      value={cue.person}
                      onChange={(event) => onChange(cue.cueId, { person: event.target.value })}
                    />
                  </span>
                  <span className="cue-sheet__length">
                    <Minutes className="cue-sheet__cell cue-sheet__cell--minutes" label={`${name} 길이(분)`} value={cue.minutes} onChange={(minutes) => onChange(cue.cueId, { minutes })} />분
                  </span>
                  <span className="cue-sheet__note">
                    <input
                      className="cue-sheet__cell"
                      aria-label={`${name} 메모`}
                      maxLength={CUE_NOTE_MAX}
                      value={cue.note}
                      onChange={(event) => onChange(cue.cueId, { note: event.target.value })}
                    />
                    <button type="button" className="cue-sheet__remove scene-press scene-press--quiet" aria-label={`${name} 삭제`} onClick={() => onRemove(cue.cueId)}>
                      <CloseIcon size={16} />
                    </button>
                  </span>
                </>
              ) : (
                <>
                  <span className="cue-sheet__name">{cue.title}</span>
                  <span className="cue-sheet__person">{cue.person}</span>
                  <span className="cue-sheet__length">{cue.minutes}분</span>
                  <span className="cue-sheet__note">{cue.note}</span>
                </>
              )}
            </li>
          );
        })}
      </ol>
      {onAdd ? (
        <button type="button" className="cue-sheet__add scene-press scene-press--row" onClick={onAdd}>
          <PlusIcon size={16} />
          순서 추가
        </button>
      ) : null}
    </div>
  );
}

function focusOnce(element: HTMLInputElement | null) {
  element?.focus();
}

/** Digits only; an emptied field counts 0 until something is typed. */
function Minutes({ value, onChange, label, className }: { value: number; onChange: (minutes: number) => void; label: string; className: string }) {
  const [text, setText] = useState<string | null>(null);
  return (
    <input
      className={className}
      aria-label={label}
      inputMode="numeric"
      value={text ?? String(value)}
      onFocus={(event) => event.target.select()}
      onChange={(event) => {
        const digits = event.target.value.replace(/\D/g, "").slice(0, 3);
        const minutes = Math.min(Number(digits), CUE_MINUTES_MAX);
        setText(digits === "" ? "" : String(minutes));
        onChange(minutes);
      }}
      onBlur={() => setText(null)}
    />
  );
}

/** What a new sheet starts from: the usual parts, or the order of another 집회. */
function Starter({ board, item, empty, onAdd, onCopy }: { board: ScheduleBoard; item: ScheduleItem; empty: boolean; onAdd: (title: string, minutes: number) => void; onCopy: (cues: Cue[]) => void }) {
  const t = useSay();
  const [choosing, setChoosing] = useState(false);
  const others = board.items.filter((entry) => entry.itemId !== item.itemId && entry.cueCount > 0);
  return (
    <div className="cue-sheet__starter">
      <div className="cue-sheet__chips">
        {USUAL.map(([title, minutes]) => (
          <Chip key={title} label={title} onClick={() => onAdd(title, minutes)} />
        ))}
        <Chip label="직접 입력" onClick={() => onAdd("", 5)} />
      </div>
      {empty && others.length > 0 ? (
        <Button variant="secondary" aria-haspopup="dialog" onClick={() => setChoosing(true)}>
          {t("다른 집회 순서 복사")}
        </Button>
      ) : null}
      {choosing ? <CopyDialog board={board} others={others} onClose={() => setChoosing(false)} onCopy={onCopy} title={t("다른 집회 순서 복사")} /> : null}
    </div>
  );
}

function Chip({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className="cue-sheet__chip scene-press scene-press--chip" onClick={onClick}>
      <PlusIcon size={16} />
      {label}
    </button>
  );
}

function CopyDialog({ board, others, title, onClose, onCopy }: { board: ScheduleBoard; others: ScheduleItem[]; title: string; onClose: () => void; onCopy: (cues: Cue[]) => void }) {
  const { eventId = "" } = useParams();
  const queryClient = useQueryClient();
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  async function copy(from: ScheduleItem) {
    setState("busy");
    try {
      const sheet = await queryClient.fetchQuery({ queryKey: queryKeys.cueSheet(eventId, from.itemId), queryFn: () => getCueSheet(eventId, from.itemId) });
      onCopy(sheet.cues.map((cue) => ({ ...newCue(cue.title, cue.minutes), person: cue.person, note: cue.note })));
      onClose();
    } catch {
      setState("failed");
    }
  }
  return (
    <ConfirmDialog title={title} dismiss="취소" onClose={onClose} scroll sheet>
      <div className="cue-sheet__sources">
        {others.map((from) => (
          <button key={from.itemId} type="button" className="cue-sheet__source scene-press scene-press--row" disabled={state === "busy"} onClick={() => void copy(from)}>
            <span className="cue-sheet__source-name">{from.title}</span>
            <span className="cue-sheet__source-sub">
              {board.days.find((entry) => entry.day === from.day)?.dayLabel ?? `${from.day}일차`} {from.startTime} · 순서 {from.cueCount}개
            </span>
          </button>
        ))}
      </div>
      {state === "failed" ? (
        <p className="event-schedule__field-error" role="alert">
          불러오지 못했어요. 다시 눌러 주세요.
        </p>
      ) : null}
    </ConfirmDialog>
  );
}

/** What runs now, how long it has left and what comes next; 이전·다음 for whoever may write. */
function LiveBar({
  cues,
  index,
  left,
  nextClock,
  offered,
  editable,
  busy,
  onMove,
}: {
  cues: readonly Cue[];
  /** The running cue, or -1. */
  index: number;
  left: number;
  nextClock: (index: number) => string;
  /** Nothing has started and the time is near. */
  offered: boolean;
  editable: boolean;
  busy: boolean;
  onMove: (from: string | null, to: string | null) => Promise<void>;
}) {
  const current = cues[index];
  if (!current) {
    const first = cues[0];
    if (!offered || !editable || !first?.title) return null;
    return (
      <div className="cue-sheet__live">
        <span className="cue-sheet__live-copy">
          <span className="cue-sheet__live-name">{first.title}</span>
          <span className="cue-sheet__live-label">{nextClock(0)} 시작</span>
        </span>
        <Button disabled={busy} onClick={() => void onMove(null, first.cueId)}>
          시작
        </Button>
      </div>
    );
  }
  const next = cues[index + 1];
  // Back to the cue that ran before this one, or to nothing started.
  const before = cues.filter((cue) => cue.startedAt !== null && cue.startedAt < (current.startedAt ?? 0)).sort((a, b) => (b.startedAt ?? 0) - (a.startedAt ?? 0))[0];
  return (
    <div className="cue-sheet__live">
      <span className="cue-sheet__live-copy" role="status">
        <span className="cue-sheet__live-now">
          <span className="cue-sheet__live-name">{current.title}</span>
          <span className={left > 0 ? undefined : "cue-sheet__late"}>{leftText(left)}</span>
        </span>
        {next ? (
          <span className="cue-sheet__live-label">
            다음 {next.title} {nextClock(index + 1)}
          </span>
        ) : null}
      </span>
      {editable ? (
        <>
          <Button variant="tertiary" disabled={busy} onClick={() => void onMove(current.cueId, before?.cueId ?? null)}>
            이전
          </Button>
          {next ? (
            <Button disabled={busy} onClick={() => void onMove(current.cueId, next.cueId)}>
              다음
            </Button>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

/** One cue on a phone. */
function CueDialog({ cue, index, count, onClose, onRemove, onDone }: { cue: Cue; index: number; count: number; onClose: () => void; onRemove?: () => void; onDone: (cue: Cue, index: number) => void }) {
  const [draft, setDraft] = useState(cue);
  const [place, setPlace] = useState(index);
  const patch = (next: Partial<Cue>) => setDraft((now) => ({ ...now, ...next }));
  const title = draft.title.trim();
  return (
    <ConfirmDialog
      title={cue.title || "순서 추가"}
      dismiss="취소"
      onClose={onClose}
      sheet
      scroll
      actions={
        <>
          {onRemove ? (
            <DialogAction variant="danger-outline" onClick={onRemove}>
              삭제
            </DialogAction>
          ) : null}
          <DialogAction variant="primary" disabled={title === ""} onClick={() => onDone({ ...draft, title }, place)}>
            저장
          </DialogAction>
        </>
      }
    >
      <div className="event-schedule__fields">
        <Field label="순서">
          <input className="event-schedule__input" maxLength={CUE_TITLE_MAX} value={draft.title} onChange={(event) => patch({ title: event.target.value })} />
        </Field>
        <div className="cue-sheet__pair">
          <Field label="담당 (선택)">
            <input className="event-schedule__input" maxLength={CUE_PERSON_MAX} value={draft.person} onChange={(event) => patch({ person: event.target.value })} />
          </Field>
          <Field label="길이(분)">
            <Minutes className="event-schedule__input" label="길이(분)" value={draft.minutes} onChange={(minutes) => patch({ minutes })} />
          </Field>
        </div>
        <Field label="메모 (선택)">
          <input className="event-schedule__input" maxLength={CUE_NOTE_MAX} value={draft.note} onChange={(event) => patch({ note: event.target.value })} />
        </Field>
        {count > 1 ? (
          <div className="cue-sheet__place">
            <span className="event-schedule__label">위치</span>
            <span className="cue-sheet__place-steps">
              <IconButton label="앞으로" icon={<ChevronUpIcon />} variant="secondary" disabled={place === 0} onClick={() => setPlace(place - 1)} />
              <span className="cue-sheet__place-number">{place + 1}번째</span>
              <IconButton label="뒤로" icon={<ChevronDownIcon />} variant="secondary" disabled={place === count - 1} onClick={() => setPlace(place + 1)} />
            </span>
          </div>
        ) : null}
      </div>
    </ConfirmDialog>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="event-schedule__field">
      <span className="event-schedule__label">{label}</span>
      {children}
    </label>
  );
}
