import { useState } from "react";
import { columnLetter } from "./formula";
import type { Freeze } from "./sheetGridTypes";

export function FreezeMenu({
  freeze,
  activeC,
  activeR,
  grouped,
  onFreeze,
}: {
  freeze: Freeze;
  activeC: number;
  activeR: number;
  grouped: boolean;
  onFreeze: (freeze: Freeze) => void;
}) {
  const [open, setOpen] = useState(false);
  const item = (label: string, next: Freeze, disabled = false) => (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onClick={() => {
        onFreeze(next);
        setOpen(false);
      }}
    >
      {label}
    </button>
  );
  return (
    <span className="sheet-palette">
      <button type="button" className="sheet-toolbar__text" aria-expanded={open} onClick={() => setOpen(!open)}>
        틀 고정
      </button>
      {open ? (
        <span className="sheet-menu sheet-menu--inline" role="menu" aria-label="틀 고정">
          {item("열 고정 없음", { ...freeze, cols: 0 })}
          {item("열 1개", { ...freeze, cols: 1 })}
          {item("열 2개", { ...freeze, cols: 2 })}
          {item(`현재 열(${columnLetter(activeC)})까지`, { ...freeze, cols: activeC + 1 })}
          <hr />
          {item("행 고정 없음", { ...freeze, rows: 0 })}
          {item("행 1개", { ...freeze, rows: 1 }, grouped)}
          {item("행 2개", { ...freeze, rows: 2 }, grouped)}
          {item("현재 행까지", { ...freeze, rows: activeR + 1 }, grouped)}
        </span>
      ) : null}
    </span>
  );
}
