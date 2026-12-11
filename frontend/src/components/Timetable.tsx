import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import { axisTop, BASE_RANGE, buildAxis, clockOf, minuteAt, pickedSpan, placeDay, MIN_BLOCK_MINUTES, type Placed, type TimedRow } from "./timetable";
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
 * Every day shows at least 07:00–24:00, so an empty day is still a timetable. With `onPick`, free time
 * works like a calendar app: a tap picks 30 minutes there, a mouse drag picks the span dragged over
 * (15-minute steps), with a draft block showing the span while dragging. On touch screens a drag scrolls
 * the page, so a tap is the way in.
 */
export function Timetable<T extends TimedRow>({
  columns,
  block,
  scrollKey,
  onPick,
}: {
  columns: TimetableColumn<T>[];
  block: (placed: Placed<T>, column: TimetableColumn<T>) => TimetableBlock;
  scrollKey?: string;
  /** Free time tapped or dragged on a column: day minutes, end past 1440 after midnight, and where it is on screen. */
  onPick?: (column: TimetableColumn<T>, start: number, end: number, spot: PickedSpot) => void;
}) {
  const layouts = useMemo(() => columns.map((column) => placeDay(column.rows)), [columns]);
  const axis = useMemo(() => {
    const stretches: [number, number][] = layouts.flat().map((entry) => [entry.start, Math.max(entry.end, entry.start + MIN_BLOCK_MINUTES)]);
    stretches.push(BASE_RANGE);
    for (const column of columns) {
      if (column.nowMinute !== null) stretches.push([column.nowMinute, column.nowMinute + 1]);
    }
    return buildAxis(stretches);
  }, [layouts, columns]);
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

  const multi = columns.length > 1;
  const style = { "--timetable-columns": columns.length, "--timetable-height": axis.height } as CSSProperties;
  // The line on the first column that has one is the one to scroll to.
  const lineColumn = columns.findIndex((column) => column.nowMinute !== null);
  return (
    <div className={`timetable${multi ? " timetable--multi" : ""}`} style={style}>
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
                  if (className) classes.push(className);
                  return (
                    <li
                      key={key}
                      className={classes.join(" ")}
                      aria-current={current ? "time" : undefined}
                      style={{
                        top: `calc(var(--timetable-scale) * ${top})`,
                        ["--block-height" as string]: `calc(var(--timetable-scale) * ${bottom - top} - 2px)`,
                        left: `calc(${(entry.lane / entry.lanes) * 100}% )`,
                        width: `calc(${100 / entry.lanes}% - 4px)`,
                      }}
                    >
                      {content}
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
