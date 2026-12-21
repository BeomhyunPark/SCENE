import { useRef } from "react";
import { dayChipLabels, rangeDays, toggleDay } from "./eventDays";
import "./ChoiceChips.css";
import "./EventDaysPicker.css";

/**
 * 띄엄띄엄 날짜 (#1324), under 시작일·종료일. A period is every day between its two dates, as before;
 * "+ 날짜 더하기" adds a day apart (17일 after 9~10일), and a day picked again comes out. Once a day is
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
  const picker = useRef<HTMLInputElement>(null);
  if (days.length === 0) return null;
  const apart = days.length !== rangeDays(days[0], days[days.length - 1]).length;
  const labels = dayChipLabels(days);

  function open() {
    const input = picker.current;
    if (!input) return;
    try {
      input.showPicker();
    } catch {
      input.focus();
    }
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
      <span className="event-days__add">
        <button type="button" className="event-days__add-button scene-press scene-press--quiet" disabled={disabled} onClick={open}>
          + 날짜 더하기
        </button>
        <input
          ref={picker}
          id={`${id}-add`}
          className="event-days__picker"
          type="date"
          tabIndex={-1}
          aria-hidden="true"
          disabled={disabled}
          value=""
          onChange={(event) => {
            const day = event.target.value;
            event.target.value = "";
            if (day) onChange(toggleDay(days, day));
          }}
        />
      </span>
    </div>
  );
}
