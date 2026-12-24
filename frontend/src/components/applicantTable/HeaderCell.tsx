import { useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import type { ColumnDef, Sort } from "./model";
import { isOperatorColumn } from "./sheet";
import { swallowNextClick } from "./sheetGridHelpers";

export function HeaderCell({
  column,
  index,
  letter,
  free,
  sorts,
  filtered,
  width,
  frozen,
  left,
  selected,
  dragging,
  onSort,
  onPoint,
  onSelect,
  onMenu,
  onResizeStart,
  onResizeFit,
  onResizeKey,
  onDragStart,
  onDragEnd,
  onDrop,
}: {
  column: ColumnDef;
  index: number;
  letter: string;
  free: boolean;
  sorts: Sort[];
  filtered: boolean;
  width: number;
  frozen: boolean;
  left?: number;
  selected: boolean;
  dragging: boolean;
  onSort: (add: boolean) => void;
  /** While a formula is typed, a press on the column puts it in (C:C); false when it did not. */
  onPoint: (extend: boolean) => boolean;
  onSelect: (extend: boolean) => void;
  onMenu: (event: ReactMouseEvent) => void;
  onResizeStart: (event: ReactPointerEvent<HTMLSpanElement>) => void;
  onResizeFit: () => void;
  onResizeKey: (delta: number) => void;
  onDragStart: () => void;
  onDragEnd: () => void;
  onDrop: () => void;
}) {
  const at = sorts.findIndex((sort) => sort.id === column.id);
  const sort = at >= 0 ? sorts[at] : null;
  const [over, setOver] = useState(false);
  return (
    <th
      scope="col"
      data-col={column.id}
      aria-colindex={index + 2}
      aria-sort={sort ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
      className={[frozen ? "roster__sticky" : "", !free && isOperatorColumn(column.id) ? "sheet-head--operator" : "", selected ? "is-selected" : "", dragging ? "is-dragging" : "", over ? "is-drop" : ""]
        .filter(Boolean)
        .join(" ") || undefined}
      style={frozen ? { left } : undefined}
      draggable={!free && column.id !== "person"}
      onMouseDownCapture={(event) => {
        if (event.button !== 0 || (event.target as HTMLElement).closest(".roster__resize")) return;
        if (!onPoint(event.shiftKey)) return;
        event.preventDefault();
        event.stopPropagation();
        swallowNextClick();
      }}
      onDragStart={(event) => {
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", column.id);
        onDragStart();
      }}
      onDragEnd={onDragEnd}
      onDragOver={(event) => {
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        onDrop();
      }}
      onContextMenu={onMenu}
    >
      <button type="button" className="sheet-head__letter" tabIndex={-1} onClick={(event) => onSelect(event.shiftKey)} aria-label={`${letter}열 선택`}>
        {letter}
      </button>
      {free ? (
        <>
          {sort || filtered ? (
            <span className="sheet-head__marks">
              {sort ? <span aria-label={sort.dir === "asc" ? "오름차순" : "내림차순"}>{sort.dir === "asc" ? "▲" : "▼"}</span> : null}
              {filtered ? (
                <svg className="sheet-head__filtered" viewBox="0 0 12 12" width="12" height="12" role="img" aria-label="필터 걸림">
                  <path d="M1 2h10L7 6.5V10L5 11V6.5z" fill="currentColor" />
                </svg>
              ) : null}
            </span>
          ) : null}
          <button type="button" className="sheet-head__menu" aria-label={`${letter}열 메뉴`} onClick={onMenu}>
            ▾
          </button>
        </>
      ) : (
      <span className="sheet-head__main">
        <button
          type="button"
          className="roster__sort"
          aria-label={`${column.label} 열, ${sort ? (sort.dir === "asc" ? "오름차순" : "내림차순") : "정렬 안 됨"}${filtered ? ", 필터 걸림" : ""}`}
          onClick={(event) => onSort(event.shiftKey)}
        >
          <span className="roster__label">{column.label}</span>
          <span className="roster__arrow" aria-hidden="true">
            {sort ? (sort.dir === "asc" ? "▲" : "▼") : ""}
            {sort && sorts.length > 1 ? <sub>{at + 1}</sub> : null}
          </span>
          {filtered ? (
            <svg className="sheet-head__filtered" viewBox="0 0 12 12" width="12" height="12" role="img" aria-label="필터 걸림">
              <path d="M1 2h10L7 6.5V10L5 11V6.5z" fill="currentColor" />
            </svg>
          ) : null}
        </button>
        <button type="button" className="sheet-head__menu" aria-label={`${column.label} 열 메뉴`} onClick={onMenu}>
          ▾
        </button>
      </span>
      )}
      <span
        className="roster__resize"
        role="separator"
        aria-orientation="vertical"
        aria-label={`${free ? letter : column.label} 열 너비`}
        aria-valuenow={width}
        aria-valuemin={64}
        aria-valuemax={640}
        tabIndex={0}
        onPointerDown={onResizeStart}
        onDoubleClick={onResizeFit}
        onKeyDown={(event) => {
          if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
            event.preventDefault();
            onResizeKey(event.key === "ArrowLeft" ? -16 : 16);
          }
        }}
      />
    </th>
  );
}
