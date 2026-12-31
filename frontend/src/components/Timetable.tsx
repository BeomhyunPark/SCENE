import { useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import {
  axisTop,
  BASE_RANGE,
  buildAxis,
  clockOf,
  draggedSpan,
  minuteAt,
  pickedSpan,
  placeDay,
  MIN_BLOCK_MINUTES,
  type Axis,
  type DragMode,
  type Placed,
  type TimedRow,
} from "./timetable";
import "./Timetable.css";

export type TimetableColumn<T extends TimedRow> = {
  key: string;
  /** Names the column's list ("1월 22일 (금)"). */
  label: string;
  /** The day bar above the column. */
  header?: ReactNode;
  rows: readonly T[];
  /** Where the current-time line goes, or null. */
  nowMinute: number | null;
};

/** The picked span's box in the window, for a popover to open beside it. */
export type PickedSpot = { top: number; bottom: number; left: number; right: number };

export type TimetableBlock = { key: string; className?: string; current?: boolean; content: ReactNode };

/** Where a dragged block was dropped: the column and day minutes (end past 1440 after midnight, null when the item has none). */
export type TimetableMove<T extends TimedRow> = { column: TimetableColumn<T>; start: number; end: number | null };

/** A mouse or pen press turns into a drag after this many pixels; less is a click. */
export const DRAG_THRESHOLD_PX = 4;
/** A finger must rest this long on a block before it can drag it; moving sooner scrolls the page. */
export const LONG_PRESS_MS = 450;
/** A finger that moves this far before the long press is scrolling. */
const LONG_PRESS_SLOP_PX = 8;

type Drag<T extends TimedRow> = {
  pointerId: number;
  element: Element;
  blockKey: string;
  row: T;
  mode: DragMode;
  from: string;
  span: { start: number; end: number | null };
  /** How long the block is drawn (an item without an end is cut at the next start or an hour). */
  shown: number;
  /** Day minute under the pointer when it went down. */
  grab: number;
  x: number;
  y: number;
  /** Started: past the threshold (mouse, pen) or the long press (touch). */
  active: boolean;
  /** Esc: the block is back, and the release that follows does nothing. */
  cancelled: boolean;
  timer: ReturnType<typeof setTimeout> | null;
};

type Landing = { blockKey: string; column: string; start: number; end: number | null; shown: number };

/** The day minute at a pointer's height in a column (the columns share one axis). */
function minuteIn(axis: Axis, column: Element, clientY: number): number {
  const box = column.getBoundingClientRect();
  const scale = Number.parseFloat(getComputedStyle(column).getPropertyValue("--timetable-scale")) || 1;
  return minuteAt(axis, (clientY - box.top) / scale);
}

/**
 * 시간표 (#466): hour labels on the left, each item a block as long as it lasts, overlapping items side by
 * side, long empty stretches folded, and a line at the current time on today's column. Follows the SCENE
 * 시간표 frame (SCENE Design System, "01 시간표 · 행사 3일" 172:3, Venture harvest): a 시간 · day header
 * row, hour labels on the left, neutral blocks with time → title → context (Calendar / Event Item 79:33,
 * where colour carries state only), and the Venture Daily/Weekly calendars' red current-time line. One
 * column on phones (Day); wide screens can show every day side by side (Week).
 *
 * Each column is an `<ol>` of blocks in time order, so the list still reads top to bottom without the
 * picture. `scrollKey` brings the current-time line into view once each time it changes (opening the
 * screen, picking another day); the minute ticks do not scroll.
 *
 * A day to add to shows at least 07:00–24:00, so an empty day is still a timetable; one that is only read
 * starts at its first item. With `onPick`, free time
 * works like a calendar app: a tap picks 30 minutes there, a mouse drag picks the span dragged over
 * (15-minute steps), with a draft block showing the span while dragging. On touch screens a drag scrolls
 * the page, so a tap is the way in.
 *
 * With `onMove`, blocks move like a calendar app's (#1114): drag a block to another time (or, with days side
 * by side, another day), or its top or bottom edge to change the start or end, in the same 15-minute steps.
 * A preview shows where it lands; Esc cancels. A press that barely moves is still a click on the block. On
 * touch screens a drag scrolls, so a finger rests on the block (a long press) before it can drag it.
 */
export function Timetable<T extends TimedRow>({
  columns,
  block,
  scrollKey,
  fromFirst = false,
  onPick,
  onMove,
}: {
  columns: TimetableColumn<T>[];
  block: (placed: Placed<T>, column: TimetableColumn<T>) => TimetableBlock;
  scrollKey?: string;
  /** Leave out the empty morning before the first item, also where items can be added. */
  fromFirst?: boolean;
  /** Free time tapped or dragged on a column: day minutes, end past 1440 after midnight, and where it is on screen. */
  onPick?: (column: TimetableColumn<T>, start: number, end: number, spot: PickedSpot) => void;
  /** A block dragged to a new place, once on drop and only when it changed. */
  onMove?: (row: T, to: TimetableMove<T>) => void;
}) {
  const editable = onPick !== undefined;
  const layouts = useMemo(() => columns.map((column) => placeDay(column.rows)), [columns]);
  const axis = useMemo(() => {
    const stretches: [number, number][] = layouts.flat().map((entry) => [entry.start, Math.max(entry.end, entry.start + MIN_BLOCK_MINUTES)]);
    // Someone who only reads the day starts at its first item; the empty morning is there to add to.
    if (stretches.length === 0 || (editable && !fromFirst)) stretches.push(BASE_RANGE);
    else if (editable) stretches.push([Math.min(...stretches.map(([from]) => from)), BASE_RANGE[1]]);
    for (const column of columns) {
      if (column.nowMinute !== null) stretches.push([column.nowMinute, column.nowMinute + 1]);
    }
    return buildAxis(stretches);
  }, [layouts, columns, editable, fromFirst]);
  const lineRef = useRef<HTMLDivElement>(null);
  const scrolled = useRef<string | undefined>(undefined);
  const nowMinute = columns.find((column) => column.nowMinute !== null)?.nowMinute ?? null;
  const hasLine = nowMinute !== null;

  useEffect(() => {
    if (scrollKey === undefined || scrolled.current === scrollKey || !hasLine) return;
    const line = lineRef.current;
    if (line && typeof line.scrollIntoView === "function") line.scrollIntoView({ block: "center" });
    scrolled.current = scrollKey;
  }, [scrollKey, hasLine]);

  // Drag to pick: where it started and where the pointer is now, in day minutes.
  const [draft, setDraft] = useState<{ key: string; from: number; to: number | null } | null>(null);
  const pointer = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const scale = Number.parseFloat(getComputedStyle(event.currentTarget).getPropertyValue("--timetable-scale")) || 1;
    return minuteAt(axis, (event.clientY - box.top) / scale);
  };
  const pickHandlers = (column: TimetableColumn<T>) =>
    onPick
      ? {
          onPointerDown: (event: PointerEvent<HTMLDivElement>) => {
            // Only free time: a press on a block opens that block.
            if (event.button !== 0 || (event.target as Element).closest(".timetable__block")) return;
            const target = event.currentTarget;
            if (event.pointerType === "mouse" && typeof target.setPointerCapture === "function") target.setPointerCapture(event.pointerId);
            setDraft({ key: column.key, from: pointer(event), to: null });
          },
          onPointerMove: (event: PointerEvent<HTMLDivElement>) => {
            if (!draft || draft.key !== column.key || event.pointerType !== "mouse") return;
            const at = pointer(event);
            if (draft.to !== null || Math.abs(at - draft.from) >= 10) setDraft({ ...draft, to: at });
          },
          onPointerUp: (event: PointerEvent<HTMLDivElement>) => {
            if (!draft || draft.key !== column.key) return;
            const span = pickedSpan(draft.from, draft.to);
            setDraft(null);
            const box = event.currentTarget.getBoundingClientRect();
            const scale = Number.parseFloat(getComputedStyle(event.currentTarget).getPropertyValue("--timetable-scale")) || 1;
            const spot = { left: box.left, right: box.right, top: box.top + scale * axisTop(axis, span.start), bottom: box.top + scale * axisTop(axis, span.end) };
            onPick(column, span.start, span.end, spot);
          },
          onPointerCancel: () => setDraft(null),
        }
      : {};

  // Drag a block (#1114). The live drag is a ref so pointer moves read the latest; `landing` draws the preview.
  const rootRef = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag<T> | null>(null);
  const [landing, setLanding] = useState<Landing | null>(null);
  // A drag ends with a click on the block; that click is not a press on it.
  const swallowClick = useRef(false);

  function stopDrag() {
    const current = drag.current;
    if (current?.timer) clearTimeout(current.timer);
    drag.current = null;
    setLanding(null);
  }

  /** The click a drag's release makes comes right after it, in the same task. */
  function swallowNextClick() {
    swallowClick.current = true;
    setTimeout(() => {
      swallowClick.current = false;
    }, 0);
  }

  // Esc puts the block back. A finger dragging a block must not scroll the page meanwhile.
  const dragging = landing !== null;
  useEffect(() => {
    if (!dragging) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !drag.current) return;
      event.preventDefault();
      drag.current.cancelled = true;
      setLanding(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dragging]);
  useEffect(() => {
    const root = rootRef.current;
    if (!root || !onMove) return;
    const onTouchMove = (event: TouchEvent) => {
      if (drag.current?.active && event.cancelable) event.preventDefault();
    };
    root.addEventListener("touchmove", onTouchMove, { passive: false });
    return () => root.removeEventListener("touchmove", onTouchMove);
  }, [onMove]);
  useEffect(() => () => {
    if (drag.current?.timer) clearTimeout(drag.current.timer);
  }, []);

  /** The landing under the pointer: the column it is over (days side by side) and the dragged span. */
  function landingAt(current: Drag<T>, clientX: number, clientY: number): Landing {
    const columnEls = Array.from(rootRef.current?.querySelectorAll(".timetable__column") ?? []);
    let column = current.from;
    if (current.mode === "move" && columnEls.length > 1) {
      const index = columnEls.findIndex((el) => {
        const box = el.getBoundingClientRect();
        return clientX >= box.left && clientX < box.right;
      });
      if (index !== -1) column = columns[index]?.key ?? column;
    }
    const at = columnEls[0] ? minuteIn(axis, columnEls[0], clientY) : current.grab;
    const span = draggedSpan(current.span, current.mode, at - current.grab);
    return { blockKey: current.blockKey, column, shown: current.shown, ...span };
  }

  function activate(current: Drag<T>, clientX: number, clientY: number) {
    current.active = true;
    current.timer = null;
    // Captured, the release still counts when it lands outside the window.
    if (typeof current.element.setPointerCapture === "function") {
      try {
        current.element.setPointerCapture(current.pointerId);
      } catch {
        // The pointer may already be gone; the drag then ends on the next up or cancel.
      }
    }
    setLanding(landingAt(current, clientX, clientY));
  }

  function dragMove(event: globalThis.PointerEvent) {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId || current.cancelled) return;
    const far = Math.hypot(event.clientX - current.x, event.clientY - current.y);
    if (!current.active) {
      if (event.pointerType === "touch") {
        // Moving before the long press is a scroll: let the page have it.
        if (far > LONG_PRESS_SLOP_PX) stopDrag();
        return;
      }
      if (far >= DRAG_THRESHOLD_PX) activate(current, event.clientX, event.clientY);
      return;
    }
    const next = landingAt(current, event.clientX, event.clientY);
    setLanding((before) => (before && before.column === next.column && before.start === next.start && before.end === next.end ? before : next));
  }

  function dragEnd(event: globalThis.PointerEvent) {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    if (!current.active || event.type === "pointercancel") {
      stopDrag();
      return;
    }
    swallowNextClick();
    const dropped = current.cancelled ? null : landingAt(current, event.clientX, event.clientY);
    stopDrag();
    if (!dropped || !onMove) return;
    const target = columns.find((entry) => entry.key === dropped.column);
    const same = dropped.column === current.from && dropped.start === current.span.start && dropped.end === current.span.end;
    if (target && !same) onMove(current.row, { column: target, start: dropped.start, end: dropped.end });
  }

  // Once a block is pressed, the pointer is followed on the whole page: dragging an edge leaves the block
  // before the drag starts. The handlers are read fresh on every event.
  const dragEvents = useRef({ dragMove, dragEnd });
  useEffect(() => {
    dragEvents.current = { dragMove, dragEnd };
  });
  const pressed = useRef<(() => void) | null>(null);
  function follow() {
    pressed.current?.();
    const move = (event: globalThis.PointerEvent) => dragEvents.current.dragMove(event);
    const end = (event: globalThis.PointerEvent) => {
      dragEvents.current.dragEnd(event);
      if (!drag.current) pressed.current?.();
    };
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", end);
    document.addEventListener("pointercancel", end);
    pressed.current = () => {
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", end);
      document.removeEventListener("pointercancel", end);
      pressed.current = null;
    };
  }
  useEffect(() => () => pressed.current?.(), []);

  const moveHandlers = (entry: Placed<T>, column: TimetableColumn<T>, blockKey: string) =>
    onMove
      ? {
          onPointerDown: (event: PointerEvent<HTMLLIElement>) => {
            if (event.button !== 0 || drag.current) return;
            const edge = (event.target as Element).closest("[data-edge]")?.getAttribute("data-edge");
            const mode: DragMode = edge === "start" || edge === "end" ? edge : "move";
            const columnEl = event.currentTarget.closest(".timetable__column");
            if (!columnEl) return;
            const current: Drag<T> = {
              pointerId: event.pointerId,
              element: event.currentTarget,
              blockKey,
              row: entry.row,
              mode,
              from: column.key,
              span: { start: entry.start, end: entry.realEnd },
              shown: entry.end - entry.start,
              grab: minuteIn(axis, columnEl, event.clientY),
              x: event.clientX,
              y: event.clientY,
              active: false,
              cancelled: false,
              timer: null,
            };
            drag.current = current;
            follow();
            if (event.pointerType === "touch") {
              const { clientX, clientY } = event;
              current.timer = setTimeout(() => {
                if (drag.current !== current) return;
                // A short buzz says the block is picked up, where the phone can.
                if (typeof navigator.vibrate === "function") navigator.vibrate(10);
                activate(current, clientX, clientY);
              }, LONG_PRESS_MS);
            }
          },
          // Links in a block would otherwise start the browser's own link drag.
          onDragStart: (event: MouseEvent<HTMLLIElement>) => event.preventDefault(),
          // A long press on a phone would open the link menu instead of picking the block up.
          onContextMenu: (event: MouseEvent<HTMLLIElement>) => {
            if (drag.current) event.preventDefault();
          },
        }
      : {};

  // Kept even when moving stops (a save starting on drop), since the release's click comes after that render.
  const onBlockClick = (event: MouseEvent<HTMLLIElement>) => {
    if (!swallowClick.current) return;
    swallowClick.current = false;
    event.preventDefault();
    event.stopPropagation();
  };

  const multi = columns.length > 1;
  const style = { "--timetable-columns": columns.length, "--timetable-height": axis.height } as CSSProperties;
  // The line on the first column that has one is the one to scroll to.
  const lineColumn = columns.findIndex((column) => column.nowMinute !== null);
  return (
    <div ref={rootRef} className={`timetable${multi ? " timetable--multi" : ""}${dragging ? " timetable--dragging" : ""}`} style={style}>
      {columns.some((column) => column.header) ? (
        <div className="timetable__headers">
          <span className="timetable__corner">시간</span>
          {columns.map((column) => (
            <div key={column.key} className={`timetable__header${column.nowMinute !== null ? " timetable__header--today" : ""}`}>
              {column.header}
            </div>
          ))}
        </div>
      ) : null}
      <div className="timetable__body">
        <div className="timetable__gutter" aria-hidden="true">
          {axis.ticks.map((tick) => (
            <span key={tick.minute} className="timetable__tick" style={{ top: `calc(var(--timetable-scale) * ${tick.top})` }}>
              {clockOf(tick.minute)}
            </span>
          ))}
        </div>
        {columns.map((column, index) => {
          const placed = layouts[index];
          const attach = index === lineColumn;
          return (
            <div key={column.key} className={`timetable__column${onPick ? " timetable__column--pick" : ""}`} {...pickHandlers(column)}>
              <div className="timetable__grid" aria-hidden="true">
                {axis.ticks.map((tick) => (
                  <span key={tick.minute} className="timetable__hour" style={{ top: `calc(var(--timetable-scale) * ${tick.top})` }} />
                ))}
                {axis.parts
                  .filter((part) => part.kind === "fold")
                  .map((part) => (
                    <span key={part.from} className="timetable__fold" style={{ top: `calc(var(--timetable-scale) * ${part.top})` }} />
                  ))}
              </div>
              <ol className="timetable__list" aria-label={column.label}>
                {placed.map((entry) => {
                  const { key, className, current, content } = block(entry, column);
                  const top = axisTop(axis, entry.start);
                  const bottom = axisTop(axis, Math.max(entry.end, entry.start + MIN_BLOCK_MINUTES));
                  const classes = ["timetable__block"];
                  if (entry.realEnd === null) classes.push("timetable__block--open");
                  if (onMove) classes.push("timetable__block--movable");
                  if (landing?.blockKey === key) classes.push("timetable__block--lifted");
                  if (className) classes.push(className);
                  return (
                    <li
                      key={key}
                      className={classes.join(" ")}
                      aria-current={current ? "time" : undefined}
                      onClickCapture={onBlockClick}
                      {...moveHandlers(entry, column, key)}
                      style={{
                        top: `calc(var(--timetable-scale) * ${top})`,
                        ["--block-height" as string]: `calc(var(--timetable-scale) * ${bottom - top} - 2px)`,
                        left: `calc(${(entry.lane / entry.lanes) * 100}% )`,
                        width: `calc(${100 / entry.lanes}% - 4px)`,
                      }}
                    >
                      {content}
                      {onMove && entry.realEnd !== null ? (
                        <>
                          <span className="timetable__edge timetable__edge--start" data-edge="start" aria-hidden="true" />
                          <span className="timetable__edge timetable__edge--end" data-edge="end" aria-hidden="true" />
                        </>
                      ) : null}
                    </li>
                  );
                })}
              </ol>
              {draft && draft.key === column.key && draft.to !== null
                ? (() => {
                    const span = pickedSpan(draft.from, draft.to);
                    const top = axisTop(axis, span.start);
                    return (
                      <div
                        className="timetable__draft"
                        aria-hidden="true"
                        style={{ top: `calc(var(--timetable-scale) * ${top})`, height: `calc(var(--timetable-scale) * ${axisTop(axis, span.end) - top})` }}
                      >
                        {clockOf(span.start)}–{clockOf(span.end)}
                      </div>
                    );
                  })()
                : null}
              {landing && landing.column === column.key
                ? (() => {
                    const top = axisTop(axis, landing.start);
                    const shownEnd = landing.end ?? landing.start + landing.shown;
                    const bottom = axisTop(axis, Math.max(shownEnd, landing.start + MIN_BLOCK_MINUTES));
                    return (
                      <div
                        className="timetable__draft timetable__draft--move"
                        aria-hidden="true"
                        style={{ top: `calc(var(--timetable-scale) * ${top})`, height: `calc(var(--timetable-scale) * ${bottom - top})` }}
                      >
                        {clockOf(landing.start)}
                        {landing.end !== null ? `–${clockOf(landing.end)}` : ""}
                      </div>
                    );
                  })()
                : null}
              {column.nowMinute !== null ? (
                <div
                  ref={attach ? lineRef : undefined}
                  className="timetable__now"
                  aria-hidden="true"
                  style={{ top: `calc(var(--timetable-scale) * ${axisTop(axis, column.nowMinute)})` }}
                />
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
