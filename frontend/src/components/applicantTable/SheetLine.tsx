import { memo, type CSSProperties, type KeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { cellKey } from "../../api/rosterSheet";
import { DataCell } from "./DataCell";
import type { RefMark } from "./formula";
import type { ColumnDef } from "./model";
import { isOperatorColumn, type SheetRowRef, type Workbook } from "./sheet";
import { NO_MARKS, type CellMark, type Editing } from "./sheetGridTypes";

export const SheetLine = memo(function SheetLine({
  refRow,
  index,
  columns,
  eventId,
  book,
  overlay,
  lefts,
  frozenCols,
  height,
  stickyTop,
  activeC,
  selLeft,
  selRight,
  selEdge,
  fillCols,
  handleC,
  editing,
  choices,
  marks,
  colors,
  onPick,
  onPickRow,
  onRowResize,
  onRowFit,
  onOpen,
  onMenu,
  onFillStart,
  onType,
  onCompositionStart,
  onCompositionEnd,
  onEditChange,
  onEditKey,
  onEditBlur,
  onChoose,
}: {
  refRow: SheetRowRef;
  index: number;
  columns: ColumnDef[];
  eventId: string;
  book: Workbook;
  overlay: Map<string, string>;
  lefts: number[];
  frozenCols: number;
  /** The row's own height when it was resized. */
  height: number | null;
  stickyTop: number | null;
  activeC: number;
  selLeft: number;
  selRight: number;
  /** Whether this row is the top (1) and/or bottom (2) of a selected range, for its border. */
  selEdge: number;
  fillCols: [number, number] | null;
  handleC: number;
  editing: Editing | null;
  choices: string[] | null;
  /** References of the formula being typed that fall on this row. */
  marks: CellMark[];
  /** The references of the formula typed in a cell of this row, to colour its text. */
  colors: { marks: RefMark[]; colors: number[] } | null;
  onPick: (r: number, c: number, extend: boolean, event: ReactMouseEvent) => void;
  onPickRow: (index: number, extend: boolean) => void;
  onRowResize: (index: number, event: ReactPointerEvent<HTMLSpanElement>) => void;
  onRowFit: (index: number) => void;
  onOpen: (r: number, c: number) => void;
  onMenu: (kind: "row" | "cell", r: number, c: number, event: ReactMouseEvent) => void;
  onFillStart: (event: ReactPointerEvent<HTMLSpanElement>) => void;
  onType: (r: number, c: number, text: string) => void;
  onCompositionStart: () => void;
  onCompositionEnd: () => void;
  onEditChange: (text: string) => void;
  onEditKey: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  onEditBlur: () => void;
  onChoose: (text: string) => void;
}) {
  const top = stickyTop === null ? undefined : stickyTop;
  const participant = refRow.kind === "participant" ? refRow.row : null;
  return (
    <tr
      data-line
      data-row={index}
      aria-rowindex={index + 2}
      aria-selected={selLeft >= 0 ? true : undefined}
      className={
        [refRow.kind === "operator" ? "sheet-row--operator" : "", stickyTop !== null ? "sheet-row--frozen" : "", height !== null ? "sheet-row--sized" : ""]
          .filter(Boolean)
          .join(" ") || undefined
      }
      style={height !== null ? ({ "--row-h": `${height}px` } as CSSProperties) : undefined}
    >
      <th
        scope="row"
        className={selLeft === 0 && selRight === columns.length - 1 ? "sheet-gutter roster__sticky is-selected" : "sheet-gutter roster__sticky"}
        style={top !== undefined ? { top } : undefined}
        onMouseDown={(event) => {
          if (event.button !== 0) return;
          onPickRow(index, event.shiftKey);
        }}
        onContextMenu={(event) => onMenu("row", index, 0, event)}
        title={refRow.kind === "operator" ? "운영 줄: 운영자만 보는 행" : undefined}
      >
        {refRow.number}
        <span
          className="sheet-row-resize"
          role="separator"
          aria-orientation="horizontal"
          aria-label={`${refRow.number}행 높이`}
          onMouseDown={(event) => event.stopPropagation()}
          onPointerDown={(event) => onRowResize(index, event)}
          onDoubleClick={() => onRowFit(index)}
        />
      </th>
      {columns.map((column, c) => {
        const key = cellKey(refRow.key, column.id);
        const pending = overlay.get(key);
        const held = refRow.kind === "operator" || isOperatorColumn(column.id);
        const text = pending ?? (held ? book.display(refRow.key, column.id) : participant ? column.text(participant) : "");
        const format = book.format(refRow.key, column.id);
        const value = held && pending === undefined ? book.value(refRow.key, column.id) : null;
        return (
          <DataCell
            key={column.id}
            column={column}
            row={participant}
            operator={refRow.kind === "operator"}
            eventId={eventId}
            text={text}
            numeric={typeof value === "number"}
            error={typeof value === "object" && value !== null}
            formula={held && book.isFormula(refRow.key, column.id)}
            format={format}
            r={index}
            c={c}
            left={c < frozenCols ? lefts[c] : undefined}
            top={top}
            active={activeC === c}
            selected={selLeft >= 0 && c >= selLeft && c <= selRight}
            edges={selLeft >= 0 && c >= selLeft && c <= selRight ? selEdge | (c === selLeft ? 4 : 0) | (c === selRight ? 8 : 0) : 0}
            filling={!!fillCols && c >= fillCols[0] && c <= fillCols[1]}
            handle={handleC === c}
            editing={editing && editing.c === c ? editing : null}
            choices={editing && editing.c === c ? choices : null}
            marks={marks.length > 0 ? marks.filter((mark) => c >= mark.c1 && c <= mark.c2) : NO_MARKS}
            colors={editing && editing.c === c ? colors : null}
            onPick={onPick}
            onOpen={onOpen}
            onMenu={onMenu}
            onFillStart={onFillStart}
            onType={onType}
            onCompositionStart={onCompositionStart}
            onCompositionEnd={onCompositionEnd}
            onEditChange={onEditChange}
            onEditKey={onEditKey}
            onEditBlur={onEditBlur}
            onChoose={onChoose}
          />
        );
      })}
    </tr>
  );
});
