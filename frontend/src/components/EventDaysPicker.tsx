import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { dayChipLabels, rangeDays, toggleDay } from "./eventDays";
import "./ChoiceChips.css";
import "./EventDaysPicker.css";

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

/** The days of `month` (YYYY-MM) laid out in weeks from Sunday, with null before the 1st and after the last. */
function monthCells(month: string): (string | null)[] {
  const [year, index] = month.split("-").map(Number);
  const first = new Date(Date.UTC(year, index - 1, 1)).getUTCDay();
  const count = new Date(Date.UTC(year, index, 0)).getUTCDate();
  const cells: (string | null)[] = Array.from({ length: first }, () => null);
  for (let date = 1; date <= count; date += 1) cells.push(`${month}-${pad(date)}`);
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

function shiftMonth(month: string, by: number): string {
  const [year, index] = month.split("-").map(Number);
  const at = new Date(Date.UTC(year, index - 1 + by, 1));
  return `${at.getUTCFullYear()}-${pad(at.getUTCMonth() + 1)}`;
}

/**
 * 띄엄띄엄 날짜 (#1324), under 시작일·종료일. A period is every day between its two dates, as before;
 * "+ 날짜 더하기" opens a month calendar of our own where a day pressed comes in and a picked day pressed
 * comes out. Only a press on a day changes the days: moving between months changes nothing. (The browser's
 * date picker put a day in on its own while one only moved between months, #1324 follow-up.) Once a day is
 * left out, the picked days show as chips, and a chip pressed takes its day out.
 */
export function EventDaysPicker({
  id,
  days,
  disabled = false,
  onChange,
}: {
  id: string;
  /** The picked days in order. */
  days: readonly string[];
  disabled?: boolean;
  onChange: (days: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState("");
  const box = useRef<HTMLSpanElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointer(event: PointerEvent) {
      if (box.current?.contains(event.target as Node | null)) return;
      setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setOpen(false);
      trigger.current?.focus();
    }
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // Opened near the screen's right edge (a phone), the calendar keeps inside it.
  useLayoutEffect(() => {
    const element = panel.current;
    if (!open || !element) return;
    element.style.left = "";
    const at = element.getBoundingClientRect();
    const over = at.right - (document.documentElement.clientWidth - 8);
    if (over > 0) element.style.left = `${-Math.min(over, at.left - 8)}px`;
  }, [open]);

  if (days.length === 0) return null;
  const apart = days.length !== rangeDays(days[0], days[days.length - 1]).length;
  const labels = dayChipLabels(days);
  const picked = new Set(days);
  const [shownYear, shownMonth] = (month || days[days.length - 1].slice(0, 7)).split("-").map(Number);

  function toggleOpen() {
    if (open) {
      setOpen(false);
      return;
    }
    setMonth(days[days.length - 1].slice(0, 7));
    setOpen(true);
  }

  return (
    <div className="event-days">
      {apart ? (
        <div className="scene-chips" role="group" aria-label="행사 날짜">
          {days.map((day, index) => (
            <button
              key={day}
              type="button"
              className="scene-chips__chip scene-press scene-press--chip event-days__chip"
              aria-pressed="true"
              aria-label={`${labels[index]} 빼기`}
              disabled={disabled || days.length === 1}
              onClick={() => onChange(toggleDay(days, day))}
            >
              {labels[index]}
            </button>
          ))}
        </div>
      ) : null}
      <span className="event-days__add" ref={box}>
        <button
          ref={trigger}
          type="button"
          className="event-days__add-button scene-press scene-press--quiet"
          aria-expanded={open}
          aria-controls={`${id}-calendar`}
          disabled={disabled}
          onClick={toggleOpen}
        >
          + 날짜 더하기
        </button>
        {open && !disabled ? (
          <div ref={panel} id={`${id}-calendar`} className="event-days__calendar" role="group" aria-label="날짜 더하기">
            <div className="event-days__month">
              <button
                type="button"
                className="event-days__nav scene-press scene-press--quiet"
                aria-label="이전 달"
                onClick={() => setMonth(shiftMonth(`${shownYear}-${pad(shownMonth)}`, -1))}
              >
                ‹
              </button>
              <span className="event-days__month-title" aria-live="polite">
                {shownYear}년 {shownMonth}월
              </span>
              <button
                type="button"
                className="event-days__nav scene-press scene-press--quiet"
                aria-label="다음 달"
                onClick={() => setMonth(shiftMonth(`${shownYear}-${pad(shownMonth)}`, 1))}
              >
                ›
              </button>
            </div>
            <div className="event-days__grid">
              {WEEKDAYS.map((weekday) => (
                <span key={weekday} className="event-days__weekday" aria-hidden="true">
                  {weekday}
                </span>
              ))}
              {monthCells(`${shownYear}-${pad(shownMonth)}`).map((day, index) =>
                day ? (
                  <button
                    key={day}
                    type="button"
                    className="event-days__day"
                    data-day={day}
                    aria-pressed={picked.has(day)}
                    aria-label={`${shownMonth}월 ${Number(day.slice(8))}일`}
                    disabled={picked.has(day) && days.length === 1}
                    onClick={() => onChange(toggleDay(days, day))}
                  >
                    {Number(day.slice(8))}
                  </button>
                ) : (
                  <span key={`blank-${index}`} aria-hidden="true" />
                ),
              )}
            </div>
          </div>
        ) : null}
      </span>
    </div>
  );
}
