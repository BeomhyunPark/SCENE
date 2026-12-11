import { useState } from "react";

export function Palette({
  label,
  icon,
  colors,
  current,
  disabled,
  onPick,
}: {
  label: string;
  disabled?: boolean;
  icon: string;
  colors: string[];
  current?: string;
  onPick: (color: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <span className="sheet-palette">
      <button
        type="button"
        className="sheet-toolbar__button"
        aria-label={label}
        title={label}
        aria-expanded={open}
        disabled={disabled}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => setOpen(!open)}
      >
        <span className="sheet-palette__icon" style={{ borderBottomColor: current ?? "transparent" }}>
          {icon}
        </span>
      </button>
      {open ? (
        <span className="sheet-palette__menu" role="group" aria-label={label}>
          {colors.map((color) => (
            <button
              key={color}
              type="button"
              className="sheet-palette__swatch"
              style={{ background: color }}
              aria-label={color}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                onPick(color);
                setOpen(false);
              }}
            />
          ))}
          <button
            type="button"
            className="sheet-palette__none"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              onPick(null);
              setOpen(false);
            }}
          >
            없음
          </button>
        </span>
      ) : null}
    </span>
  );
}
