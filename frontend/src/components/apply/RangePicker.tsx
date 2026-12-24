import type { FieldOption, FormField } from "../../api/forms";
import type { RawAnswer } from "./answerModel";
import { splitSlotLabel } from "./attendanceRange";
import { sentenceLines } from "../sentenceLines";

type Slot = { optionId: string; day: string; slot: string; canEnd: boolean };
type Day = { day: string; slots: Slot[] };

/**
 * 도착·출발 (DEC-074 `RANGE`) as one picker: the first tap is the arrival slot, the next one at or
 * after it the departure slot, and every slot between fills in. A tap after both are set starts
 * over from that slot. The two answers stay what the server takes, slot ids on both questions.
 */
export function RangePicker({
  arrival,
  departure,
  arrivalOptions,
  departureOptions,
  arrivalValue,
  departureValue,
  error,
  onArrival,
  onDeparture,
}: {
  arrival: FormField;
  departure: FormField;
  arrivalOptions: FieldOption[];
  departureOptions: FieldOption[];
  arrivalValue: RawAnswer | undefined;
  departureValue: RawAnswer | undefined;
  error: string | null;
  onArrival: (next: RawAnswer) => void;
  onDeparture: (next: RawAnswer) => void;
}) {
  const endIds = new Set(departureOptions.map((option) => option.optionId));
  const slots: Slot[] = arrivalOptions.map((option) => {
    const { day, slot } = splitSlotLabel(option.label.replace(/부터$/, ""));
    return { optionId: option.optionId, day: day ?? "", slot, canEnd: endIds.has(option.optionId) };
  });
  const days: Day[] = [];
  for (const slot of slots) {
    const last = days.at(-1);
    if (last && last.day === slot.day) last.slots.push(slot);
    else days.push({ day: slot.day, slots: [slot] });
  }
  const order = slots.map((slot) => slot.optionId);
  const from = order.indexOf(arrivalValue?.optionId ?? "");
  const to = order.indexOf(departureValue?.optionId ?? "");

  function pick(index: number) {
    const slot = slots[index];
    if (from < 0 || to >= 0 || index < from || !slot.canEnd) {
      onArrival({ optionId: slot.optionId });
      if (to >= 0 || departureValue?.optionId) onDeparture({});
      return;
    }
    onDeparture({ optionId: slot.optionId });
  }

  const id = `field-${arrival.fieldId}`;
  // Coming with everyone and leaving early is partial attendance too, so the ends say so (#1384).
  const short = (index: number) => {
    const slot = slots[index];
    return slot.day ? `${splitDay(slot.day)} ${slot.slot}` : slot.slot;
  };
  let index = -1;
  return (
    <fieldset
      id={`field-${departure.fieldId}`}
      tabIndex={-1}
      className="participant-gate__field participant-gate__group apply-range"
      aria-invalid={error ? true : undefined}
      aria-describedby={error ? `${id}-error` : undefined}
    >
      <legend className="apply-visually-hidden">{`${arrival.label} ${departure.label}`}</legend>
      {from >= 0 ? (
        <p className="apply-range__picked" role="status">
          <span>{from === 0 ? "처음부터" : short(from)}</span>
          <span aria-hidden="true">→</span>
          <span className={to >= 0 ? undefined : "apply-range__open"}>{to < 0 ? "…" : to === slots.length - 1 ? "끝까지" : short(to)}</span>
        </p>
      ) : null}
      <div className="apply-range__days">
        {days.map((day) => (
          <div key={day.day} className="apply-range__day">
            {day.day ? (
              <p className="apply-range__date">
                {splitDay(day.day)}
                <span>{weekday(day.day)}</span>
              </p>
            ) : null}
            <div className="apply-range__slots">
              {day.slots.map((slot) => {
                index += 1;
                const at = index;
                const end = at === from || at === to;
                const between = from >= 0 && to >= 0 && at > from && at < to;
                return (
                  <button
                    key={slot.optionId}
                    id={at === 0 ? id : undefined}
                    type="button"
                    className={`apply-range__slot${end ? " apply-range__slot--end" : between ? " apply-range__slot--between" : ""}`}
                    aria-pressed={end || between}
                    aria-label={slot.day ? `${slot.day} ${slot.slot}` : slot.slot}
                    onClick={() => pick(at)}
                  >
                    {slot.slot}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      {error ? (
        <p id={`${id}-error`} className="participant-gate__error">
          {sentenceLines(error)}
        </p>
      ) : null}
    </fieldset>
  );
}

/** `2월 25일 (목)` → `2월 25일`. */
function splitDay(day: string): string {
  return day.replace(/\s*\(.+\)$/, "");
}

/** `2월 25일 (목)` → `목`. */
function weekday(day: string): string {
  return day.match(/\((.+)\)$/)?.[1] ?? "";
}
