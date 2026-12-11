import type { CSSProperties, FocusEvent as ReactFocusEvent, KeyboardEvent, MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from "react";
import { Link } from "react-router";
import type { TableRow } from "../../api/applications";
import type { CellFormat } from "../../api/rosterSheet";
import { CellField } from "./CellField";
import { FUNCTION_NAMES, type RefMark } from "./formula";
import { FormulaColors } from "./FormulaColors";
import { LeaderMark } from "./LeaderMark";
import { editedText, isAdded, isEdited, type ColumnDef } from "./model";
import { isOperatorColumn } from "./sheet";
import type { CellMark, Editing } from "./sheetGridTypes";
import { StateStatus } from "./StateStatus";

export function DataCell({
  column,
  row,
  operator,
  eventId,
  text,
  numeric,
  error,
  formula,
  format,
  r,
  c,
  left,
  top,
  active,
  selected,
  edges,
  filling,
  handle,
  editing,
  choices,
  marks,
  colors,
  onPick,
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
  column: ColumnDef;
  row: TableRow | null;
  operator: boolean;
  eventId: string;
  text: string;
  numeric: boolean;
  error: boolean;
  formula: boolean;
  format: CellFormat | undefined;
  r: number;
  c: number;
  left?: number;
  top?: number;
  active: boolean;
  selected: boolean;
  /** Range border sides this cell draws: top 1, bottom 2, left 4, right 8. */
  edges: number;
  filling: boolean;
  handle: boolean;
  editing: Editing | null;
  choices: string[] | null;
  marks: CellMark[];
  colors: { marks: RefMark[]; colors: number[] } | null;
  onPick: (r: number, c: number, extend: boolean, event: ReactMouseEvent) => void;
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
  const classes = [
    left !== undefined ? "roster__sticky" : "",
    c === 0 && row ? "roster__person" : "",
    !text && column.type !== "status" ? "roster__muted" : "",
    selected ? "is-selected" : "",
    edges & 1 ? "sel-top" : "",
    edges & 2 ? "sel-bottom" : "",
    edges & 4 ? "sel-left" : "",
    edges & 8 ? "sel-right" : "",
    active ? "is-active" : "",
    filling ? "is-fill" : "",
    editing ? "is-editing" : "",
    error ? "sheet-cell--error" : "",
    formula ? "sheet-cell--formula" : "",
  ]
    .filter(Boolean)
    .join(" ");
  const align = format?.align ?? (numeric ? "right" : undefined);
  const style = {
    ...(left !== undefined ? { left } : {}),
    ...(top !== undefined ? { position: "sticky" as const, top, zIndex: left !== undefined ? 4 : 2 } : {}),
    ...(format?.fill ? { background: format.fill } : {}),
    ...(format?.color ? { color: format.color } : {}),
    ...(format?.b ? { fontWeight: 700 } : {}),
    ...(format?.i ? { fontStyle: "italic" as const } : {}),
    ...(format?.s || format?.u ? { textDecoration: [format.s ? "line-through" : "", format.u ? "underline" : ""].filter(Boolean).join(" ") } : {}),
    ...(align ? { textAlign: align } : {}),
  };
  const common = {
    "data-r": r,
    "data-c": c,
    "aria-colindex": c + 2,
    "aria-selected": selected || undefined,
    tabIndex: active ? 0 : -1,
    className: classes || undefined,
    title: text || undefined,
    style,
    onMouseDown: (event: ReactMouseEvent) => {
      if (event.button !== 0) return;
      if ((event.target as HTMLElement).closest("textarea,.sheet-choices")) return;
      onPick(r, c, event.shiftKey, event);
    },
    onContextMenu: (event: ReactMouseEvent) => {
      if (!selected) onPick(r, c, false, event);
      onMenu("cell", r, c, event);
    },
    onDoubleClick: () => onOpen(r, c),
    // A selected cell hands its focus to its field, the one place a keyboard (and an IME) types into.
    onFocus: (event: ReactFocusEvent) => {
      if (event.target === event.currentTarget) event.currentTarget.querySelector<HTMLElement>(".sheet-catcher")?.focus({ preventScroll: true });
    },
  };
  const handleBox = handle ? <span className="sheet-handle" aria-hidden="true" onPointerDown={onFillStart} /> : null;
  // Most cells carry neither: no extra nodes for them.
  const fillHandle = marks.length === 0 ? handleBox : (
    <>
      {handleBox}
      {marks.map((mark, at) => (
        <span
          key={at}
          aria-hidden="true"
          className={[
            "sheet-ref",
            mark.pointing ? "is-pointing" : "",
            mark.top ? "sheet-ref--t" : "",
            mark.bottom ? "sheet-ref--b" : "",
            c === mark.c1 ? "sheet-ref--l" : "",
            c === mark.c2 ? "sheet-ref--r" : "",
          ]
            .filter(Boolean)
            .join(" ")}
          style={{ "--ref": mark.color } as CSSProperties}
        />
      ))}
    </>
  );

  // Typed text goes into one field that lives in the selected cell before and during the edit,
  // so a Hangul syllable begun on a selected cell is composed in the same element that edits it.
  const typed = editing && editing.text !== editing.start ? editing.text.toLowerCase() : "";
  const fnMatch = editing ? /(?:^=|[(,+\-*/&^=<>]\s*)([A-Za-z]{1,})$/.exec(editing.text) : null;
  const functions = editing && editing.text.startsWith("=") && fnMatch ? FUNCTION_NAMES.filter((name) => name.startsWith(fnMatch[1].toUpperCase())).slice(0, 6) : [];
  const input =
    active || editing ? (
      <CellField
        key="field"
        label={column.label}
        text={text}
        r={r}
        c={c}
        editing={editing}
        colors={!!colors}
        complete={functions.length > 0 && fnMatch ? (value) => value.slice(0, value.length - fnMatch[1].length) + functions[0] + "(" : null}
        onType={onType}
        onCompositionStart={onCompositionStart}
        onCompositionEnd={onCompositionEnd}
        onEditChange={onEditChange}
        onEditKey={onEditKey}
        onEditBlur={onEditBlur}
      />
    ) : null;
  if (editing) {
    // Every option at first, as a dropdown; then the ones that match what is typed.
    const filtered = choices?.filter((choice) => !typed || choice.toLowerCase().includes(typed)) ?? null;
    return (
      <td {...common} title={undefined}>
        {input}
        {colors ? <FormulaColors text={editing.text} marks={colors.marks} colors={colors.colors} className="sheet-colors sheet-colors--cell" /> : null}
        {filtered && filtered.length > 0 ? (
          <span className="sheet-choices" role="listbox" aria-label="보기">
            {filtered.map((choice) => (
              <button key={choice} type="button" role="option" aria-selected={false} onMouseDown={(event) => event.preventDefault()} onClick={() => onChoose(choice)}>
                {choice}
              </button>
            ))}
          </span>
        ) : null}
        {functions.length > 0 ? (
          <span className="sheet-choices sheet-choices--functions" role="listbox" aria-label="함수">
            {functions.map((name) => (
              <button
                key={name}
                type="button"
                role="option"
                aria-selected={false}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => onEditChange(editing.text.slice(0, editing.text.length - fnMatch![1].length) + name + "(")}
              >
                {name}
              </button>
            ))}
          </span>
        ) : null}
      </td>
    );
  }
  if (column.type === "person" && row) {
    return (
      <td {...common}>
        {input}
        {/* In a narrow cell the name shortens, never the leader star or the 수정됨 / 직접 추가 tags. */}
        <span className="sheet-person">
          <span className="roster__avatar" aria-hidden="true">
            {[...text.replace(/^\d+\s+/, "")][0] ?? "?"}
          </span>
          <Link
            tabIndex={-1}
            draggable={false}
            to={`/events/${eventId}/participants/${row.applicationId}`}
            className={row.group?.leader ? "roster__name--leader" : undefined}
            onClick={(event) => {
              // Shift+click extends the range instead of opening a new window.
              if (event.shiftKey) event.preventDefault();
            }}
          >
            {text}
          </Link>
          {row.group?.leader ? <LeaderMark /> : null}
          {isEdited(row) ? (
            <span className="roster__tag roster__tag--edited" title={editedText(row)}>
              수정됨
            </span>
          ) : null}
          {isAdded(row) ? (
            <span className="roster__tag roster__tag--edited roster__tag--added" title="운영자가 직접 추가한 참가자">
              직접 추가
            </span>
          ) : null}
        </span>
        {fillHandle}
      </td>
    );
  }
  if (column.type === "group" && row) {
    return (
      <td {...common}>
        {input}
        {row.group ? (
          <>
            <span className="roster__tag roster__tag--group">{row.group.name}</span>
            {row.group.leader ? <LeaderMark /> : null}
          </>
        ) : (
          text || (operator ? "" : "–")
        )}
        {fillHandle}
      </td>
    );
  }
  if (column.type === "status" && row) {
    return (
      <td {...common}>
        {input}
        <StateStatus row={row} label={text} />
        {fillHandle}
      </td>
    );
  }
  return (
    <td {...common}>
      {input}
      {text || (operator || isOperatorColumn(column.id) ? "" : "–")}
      {fillHandle}
    </td>
  );
}
