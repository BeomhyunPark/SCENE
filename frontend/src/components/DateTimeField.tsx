import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { placePanel, type Placement } from "./panelPlacement";
import { HALF_HOURS, readTypedTime, timeLabel } from "./typedTime";
import "./Select.css";
import "./DateTimeField.css";

/** Where the list opens before a time is chosen. */
const MORNING = HALF_HOURS.indexOf("09:00");
/** One mouse wheel notch (100px) moves the list by one 40px row. */
const WHEEL_RATIO = 0.4;
/** Keeps the browser's year at four digits, so typing goes on to the month by itself. */
const MAX_DATE = "9999-12-31";

type DateTimeFieldProps = {
  /** "여는" → "여는 시각", and "여는 날짜" for the date box. */
  name: string;
  /** "2027-01-05T18:30", or "" when empty. While only one half is filled the other half is empty. */
  value: string;
  onChange: (value: string) => void;
};

/**
 * A date and a time that can be typed (#1483). The browser's own date-time box splits the time into
 * 오전/오후, hour and minute, and its columns run past several minutes per wheel notch. So on a
 * computer the time is a text box with a half-hour list. A touch screen keeps its own picker.
 */
export function DateTimeField({ name, value, onChange }: DateTimeFieldProps) {
  const id = useId();
  const [touch] = useState(() => typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches);

  if (touch) {
    return (
      <div className="date-time-field">
        <label htmlFor={id}>{name} 시각</label>
        <input id={id} type="datetime-local" max={`${MAX_DATE}T23:59`} value={value} onChange={(event) => onChange(event.target.value)} />
      </div>
    );
  }

  const [date = "", time = ""] = value.split("T");
  const join = (nextDate: string, nextTime: string) => onChange(nextDate || nextTime ? `${nextDate}T${nextTime}` : "");

  return (
    <div className="date-time-field" role="group" aria-labelledby={id}>
      <span id={id}>{name} 시각</span>
      <div className="date-time-field__boxes">
        <input
          type="date"
          aria-label={`${name} 날짜`}
          max={MAX_DATE}
          required={time !== ""}
          value={date}
          onChange={(event) => {
            const next = event.target.value;
            // Emptied, not half typed: the time goes with it.
            join(next, next || event.target.validity.badInput ? time : "");
          }}
        />
        <TimeBox label={`${name} 시각`} value={time} required={date !== ""} onChange={(next) => join(date, next)} />
      </div>
    </div>
  );
}

function TimeBox({
  label,
  value,
  required,
  onChange,
}: {
  label: string;
  value: string;
  required: boolean;
  onChange: (value: string) => void;
}) {
  const listId = useId();
  const optionId = (index: number) => `${listId}-${index}`;
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  /** What was typed and not read into a time yet; null when the box shows `value`. */
  const [typed, setTyped] = useState<string | null>(null);
  const [active, setActive] = useState(-1);
  const [placement, setPlacement] = useState<Placement | null>(null);

  const options = typed?.trim() ? readTypedTime(typed) : HALF_HOURS;
  const unread = Boolean(typed?.trim()) && options.length === 0;
  const shown = open && options.length > 0;

  function show() {
    if (inputRef.current) setPlacement(placePanel(inputRef.current));
    setActive(typed?.trim() ? 0 : HALF_HOURS.indexOf(value));
    setOpen(true);
  }

  function choose(time: string) {
    setTyped(null);
    setOpen(false);
    if (time !== value) onChange(time);
  }

  /** Leaving the box reads what was typed. Text that is not a time stays, and saving is stopped. */
  function settle() {
    setOpen(false);
    if (typed === null || unread) return;
    choose(typed.trim() ? (options[active] ?? options[0]!) : "");
  }

  // The form's own check stops 저장 and points at this box, as it does for the date.
  useEffect(() => {
    inputRef.current?.setCustomValidity(unread ? "18:30처럼 입력해 주세요." : "");
  }, [unread]);

  useLayoutEffect(() => {
    if (!open) return;
    const update = () => inputRef.current && setPlacement(placePanel(inputRef.current));
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [open]);

  // Opens on the chosen time, or on the morning.
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!shown || !list) return;
    const [hour, minute] = value.split(":").map(Number);
    const row = list.children[value ? hour! * 2 + (minute! >= 30 ? 1 : 0) : MORNING] as HTMLElement | undefined;
    if (row) list.scrollTop = row.offsetTop - (list.clientHeight - row.offsetHeight) / 2;
    // Only when it opens; later moves follow the arrow keys.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown]);

  // React's own wheel listener is passive and cannot hold the browser's scroll back.
  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey) return;
      event.preventDefault();
      // Firefox counts a mouse wheel in lines, three to a notch.
      const pixels = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? (event.deltaY * 100) / 3 : event.deltaY;
      list.scrollTop += pixels * WHEEL_RATIO;
    };
    list.addEventListener("wheel", onWheel, { passive: false });
    return () => list.removeEventListener("wheel", onWheel);
  }, []);

  function move(step: number) {
    if (!shown) {
      show();
      return;
    }
    const next = active < 0 ? MORNING : Math.min(Math.max(active + step, 0), options.length - 1);
    setActive(next);
    listRef.current?.children[next]?.scrollIntoView?.({ block: "nearest" });
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      move(event.key === "ArrowDown" ? 1 : -1);
    } else if (event.key === "Enter" && !unread && (typed !== null || (shown && active >= 0))) {
      // Takes the time; the next Enter saves the form.
      event.preventDefault();
      if (typed !== null) settle();
      else choose(options[active]!);
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      event.stopPropagation();
      setTyped(null);
      setOpen(false);
    }
  }

  return (
    <>
      <input
        ref={inputRef}
        type="text"
        role="combobox"
        aria-label={label}
        aria-autocomplete="list"
        aria-expanded={shown}
        aria-controls={listId}
        aria-activedescendant={shown && active >= 0 ? optionId(active) : undefined}
        aria-invalid={unread && !open ? true : undefined}
        autoComplete="off"
        placeholder="예: 18:30"
        required={required}
        value={typed ?? timeLabel(value)}
        onFocus={(event) => {
          event.currentTarget.select();
          show();
        }}
        onClick={() => {
          if (!open) show();
        }}
        onChange={(event) => {
          if (!open) show();
          setTyped(event.target.value);
          setActive(event.target.value.trim() ? 0 : -1);
        }}
        onKeyDown={onKeyDown}
        onBlur={settle}
      />
      <ul
        ref={listRef}
        id={listId}
        role="listbox"
        aria-label={label}
        tabIndex={-1}
        hidden={!shown}
        className="scene-select__panel"
        style={placement ?? undefined}
        // Pressing the list keeps the focus in the box.
        onMouseDown={(event) => event.preventDefault()}
      >
        {shown
          ? options.map((time, index) => (
              <li
                key={time}
                id={optionId(index)}
                role="option"
                aria-selected={time === value}
                className={`scene-select__option${index === active ? " scene-select__option--active" : ""}`}
                onClick={() => choose(time)}
              >
                {timeLabel(time)}
              </li>
            ))
          : null}
      </ul>
    </>
  );
}
