import { useEffect, useLayoutEffect, useMemo, useRef, useState, type AriaAttributes, type KeyboardEvent } from "react";
import { koreaGapLabel } from "./eventTimeZone";
import { placePanel, type Placement } from "./panelPlacement";
import { zonePlace } from "./zonePlaces";
import { searchZonePlaces } from "./zoneSearch";
import "./Select.css";
import "./ZonePicker.css";

type ZonePickerProps = {
  id: string;
  /** The IANA id the event stores. */
  value: string;
  onChange: (zone: string) => void;
  /** When the gap to Korea is measured (the event's first day, for summer time abroad). */
  atMs: number;
  disabled?: boolean;
  "aria-labelledby"?: string;
  "aria-invalid"?: AriaAttributes["aria-invalid"];
};

/**
 * The event's time zone, picked by typing a country or a city (#1415). The box shows the chosen
 * place; typing anything (a slip, first consonants, English, a city) lists the places that fit,
 * each with its gap to Korea. Before anything is typed the usual places are listed.
 */
export function ZonePicker({ id, value, onChange, atMs, disabled = false, ...aria }: ZonePickerProps) {
  const listId = `${id}-listbox`;
  const optionId = (index: number) => `${id}-option-${index}`;
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const chosen = zonePlace(value);
  const chosenLabel = chosen?.label ?? value;
  const [open, setOpen] = useState(false);
  /** What was typed since the box was opened; null while nothing was. */
  const [typed, setTyped] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const [placement, setPlacement] = useState<Placement | null>(null);

  const results = useMemo(() => (open ? searchZonePlaces(typed ?? "") : []), [open, typed]);

  function anchor(): HTMLElement | null {
    const input = inputRef.current;
    return (input?.closest(".event-create__control") as HTMLElement | null) ?? input;
  }

  function show() {
    if (disabled) return;
    const box = anchor();
    if (box) setPlacement(placePanel(box));
    if (!open) {
      setTyped(null);
      const index = searchZonePlaces("").findIndex((place) => place.zone === value);
      setActive(Math.max(index, 0));
    }
    setOpen(true);
  }

  function close() {
    setOpen(false);
    setTyped(null);
  }

  function commit(index: number) {
    const place = results[index];
    if (!place) return;
    close();
    if (place.zone !== value) onChange(place.zone);
  }

  useLayoutEffect(() => {
    if (!open) return;
    const update = () => {
      const box = anchor();
      if (box) setPlacement(placePanel(box));
    };
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const node = document.getElementById(optionId(active));
    if (node && typeof node.scrollIntoView === "function") node.scrollIntoView({ block: "nearest" });
    // optionId depends only on id
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, open, id]);

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        if (!open) show();
        else setActive((current) => Math.min(current + 1, results.length - 1));
        return;
      case "ArrowUp":
        event.preventDefault();
        if (open) setActive((current) => Math.max(current - 1, 0));
        return;
      case "Enter":
        if (!open) return;
        event.preventDefault();
        commit(active);
        return;
      case "Escape":
        if (!open) return;
        event.preventDefault();
        event.stopPropagation();
        close();
        return;
      case "Tab":
        close();
        return;
      default:
        break;
    }
  }

  // "한국" already says it: no "한국과 같음" beside it.
  const gap = value === "Asia/Seoul" ? "" : koreaGapLabel(value, atMs);

  return (
    <span className="zone-picker">
      <input
        ref={inputRef}
        id={id}
        type="text"
        role="combobox"
        className="zone-picker__input"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="search"
        disabled={disabled}
        value={typed ?? chosenLabel}
        placeholder={chosenLabel}
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open && results.length > 0 ? optionId(active) : undefined}
        {...aria}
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
          setActive(0);
        }}
        onKeyDown={onKeyDown}
        onBlur={(event) => {
          const next = event.relatedTarget as Node | null;
          if (next && listRef.current?.contains(next)) return;
          close();
        }}
      />
      {!open && gap ? (
        <span className="zone-picker__gap" aria-hidden="true">
          {gap}
        </span>
      ) : null}
      <ul
        ref={listRef}
        id={listId}
        role="listbox"
        tabIndex={-1}
        hidden={!open}
        className="scene-select__panel zone-picker__panel"
        style={
          placement
            ? {
                left: placement.left,
                minWidth: placement.minWidth,
                maxWidth: placement.maxWidth,
                maxHeight: placement.maxHeight,
                top: placement.top,
                bottom: placement.bottom,
              }
            : undefined
        }
        // 목록을 눌러도 포커스는 입력 칸에 남는다.
        onMouseDown={(event) => event.preventDefault()}
      >
        {open && results.length === 0 ? (
          <li className="scene-select__option zone-picker__none" role="option" aria-disabled="true" aria-selected={false}>
            맞는 곳이 없어요
          </li>
        ) : null}
        {open
          ? results.map((place, index) => (
              <li
                key={place.zone}
                id={optionId(index)}
                role="option"
                className={`scene-select__option${index === active ? " scene-select__option--active" : ""}`}
                aria-selected={place.zone === value}
                data-value={place.zone}
                onMouseMove={() => {
                  if (active !== index) setActive(index);
                }}
                onClick={() => commit(index)}
              >
                <span className="scene-select__option-label">{place.label}</span>
                <span className="zone-picker__option-gap">{koreaGapLabel(place.zone, atMs)}</span>
              </li>
            ))
          : null}
      </ul>
    </span>
  );
}
