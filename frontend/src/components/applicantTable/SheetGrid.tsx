import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent as ReactClipboardEvent,
  type FocusEvent as ReactFocusEvent,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { sentenceLines } from "../sentenceLines";
import { StateStatus } from "./StateStatus";
import { Link } from "react-router";
import type { TableRow } from "../../api/applications";
import { cellKey, type CellFormat } from "../../api/rosterSheet";
import { address, closeParens, columnLetter, formulaRefs, FUNCTION_NAMES, pointRef, quoteSheet, REF_COLORS, refColorIndexes, shiftFormula, type RefMark } from "./formula";
import type { FormulaDraft, Point, PointFrom, Pointing } from "./pointing";
import { fitHeight, fitWidth, textMeasure } from "./fitSize";
import {
  editedText,
  isAdded,
  isEdited,
  clampHeight,
  clampWidth,
  defaultWidth,
  groupRows,
  summarize,
  type ColumnDef,
  type Density,
  type Sort,
} from "./model";
import { fillSeries, isOperatorColumn, operatorKey, parseAddress, parseClipboard, participantKey, type SheetRowRef, type Workbook } from "./sheet";
import type { CellWrite, SheetEditor } from "./useRosterSheet";
import { FILL_COLORS, TEXT_COLORS } from "./sheetPalette";
import "./SheetGrid.css";

type Cell = { r: number; c: number };
type Range = { top: number; bottom: number; left: number; right: number };

/** One line of the grid body: a group header or a sheet row at flat index `index`. */
type Line = { kind: "group"; key: string; label: string; count: number; open: boolean } | { kind: "row"; ref: SheetRowRef; index: number };

/**
 * `typed`: the edit began by typing into a selected cell, so the arrow keys commit and move as in
 * Sheets; an edit opened with Enter, F2 or a double click keeps the arrows for the caret.
 */
type Editing = { r: number; c: number; text: string; bar: boolean; start: string; typed?: boolean; point?: Point | null };

/** Keys the IME may swallow while a syllable is composed; replayed once it is committed. */
type ImeKey = { name: string; shift: boolean };

/** Whether a key press belongs to an IME composition (Hangul and friends) rather than to the sheet. */
function composing(event: KeyboardEvent<HTMLElement>): boolean {
  return event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229;
}

/** Whether a moment taken with `performance.now()` was within the last 150 ms. */
function justNow(at: number): boolean {
  return performance.now() - at <= 150;
}

const ARROWS: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
/** A reference of the formula being typed, drawn on one row of the sheet (#946). */
type CellMark = { c1: number; c2: number; top: boolean; bottom: boolean; color: string; pointing: boolean };
const NO_MARKS: CellMark[] = [];
type Menu = { x: number; y: number; kind: "column" | "row" | "cell"; c: number; r: number } | null;

export type Freeze = { cols: number; rows: number };

const PAGE_STEP = 10;
const OVERSCAN = 480;
const GUTTER = 52;
const ROW_H = { comfortable: 44, compact: 32 } as const;
const GROUP_H = 40;

const COLORS = TEXT_COLORS;
const FILLS = FILL_COLORS;

/**
 * The sheet of 참가 현황 (#308, #509). A spreadsheet over the applicants: column letters and fixed
 * row numbers, a formula bar, typing into a cell (or Enter, F2, double click) to edit, Tab/Enter to
 * move, paste of a range from Sheets or Excel, the fill handle, Ctrl+Z/Y, formats and conditional
 * formats, frozen rows and columns, and operator rows under the participants. Where a value is saved
 * depends on the cell (see useRosterSheet). Rows outside the visible part are not drawn.
 */
export function SheetGrid({
  eventId,
  columns,
  rows,
  operatorRows,
  book,
  editor,
  summaryRows,
  sorts,
  widths,
  heights,
  density,
  groupBy,
  freeze,
  toolbarEnd,
  onFreeze,
  onSort,
  onResize,
  onResizeColumns,
  onResizeRows,
  onOpen,
  onEdit,
  onHide,
  onMove,
  filtered,
  hiddenColumns,
  onShow,
  onFilter,
  onRules,
  free = false,
  label = "신청자 명단",
  pointing,
}: {
  eventId: string;
  columns: ColumnDef[];
  rows: TableRow[];
  operatorRows: SheetRowRef[];
  book: Workbook;
  editor: SheetEditor;
  summaryRows: TableRow[];
  sorts: Sort[];
  widths: Record<string, number>;
  /** Row heights in px by row key; a row not listed has the density's height. */
  heights: Record<string, number>;
  density: Density;
  groupBy: ColumnDef | null;
  freeze: Freeze;
  toolbarEnd?: ReactNode;
  onFreeze: (freeze: Freeze) => void;
  onSort: (id: string, add: boolean, dir?: "asc" | "desc" | null) => void;
  onResize: (id: string, width: number) => void;
  /** Several column widths at once (fit to content, or one drag over a selection). */
  onResizeColumns: (widths: Record<string, number>) => void;
  /** Several row heights at once, by row key. */
  onResizeRows: (heights: Record<string, number>) => void;
  onOpen: (row: TableRow) => void;
  onEdit?: (row: TableRow) => void;
  onHide: (id: string) => void;
  onMove: (id: string, before: string | null) => void;
  /** Column ids with a filter on; their headers carry a mark. */
  filtered: ReadonlySet<string>;
  /** Columns not shown, offered again by the column menu. */
  hiddenColumns: ColumnDef[];
  onShow: (id: string, after: string) => void;
  /** Opens the filter on that column; `clear` takes it off instead. */
  onFilter: (id: string, clear?: boolean) => void;
  onRules: (colId: string | null) => void;
  /**
   * A free tab (#855): only its own rows and columns, every cell typed into. Column headers are
   * letters; hidden columns, conditional formats and the totals line belong to the participant
   * sheet and are left out. Sorting and filters are the tab's own (tabFilter.ts) and only change
   * which of `operatorRows` are drawn where.
   */
  free?: boolean;
  /** The grid's name for screen readers. */
  label?: string;
  /** Clicking cells into formulas, also from another tab (#946). */
  pointing?: Pointing;
}) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [active, setActive] = useState<Cell>({ r: 0, c: 0 });
  const [anchor, setAnchor] = useState<Cell | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [fill, setFill] = useState<Range | null>(null);
  const [menu, setMenu] = useState<Menu>(null);
  const [notice, setNotice] = useState("");
  const [dragWidths, setDragWidths] = useState<Record<string, number>>({});
  const [dragHeights, setDragHeights] = useState<Record<string, number>>({});
  const [dragColumn, setDragColumn] = useState<string | null>(null);
  const body = useRef<HTMLTableSectionElement>(null);
  const head = useRef<HTMLTableSectionElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const focusAfterMove = useRef(false);
  const clip = useRef<{ text: string; raw: string[][]; origin: Cell; cut: boolean } | null>(null);
  const barInput = useRef<HTMLTextAreaElement>(null);
  /** Where the caret goes in the editor after a reference was clicked into it. */
  const caretAfter = useRef<number | null>(null);
  const [port, setPort] = useState({ top: 0, height: 0 });
  const [headH, setHeadH] = useState(36);

  const { lines, flat } = useMemo(() => {
    const out: Line[] = [];
    const flatRows: SheetRowRef[] = [];
    const push = (ref: SheetRowRef) => {
      out.push({ kind: "row", ref, index: flatRows.length });
      flatRows.push(ref);
    };
    const refOf = (row: TableRow): SheetRowRef => {
      const key = participantKey(row);
      return { kind: "participant", key, row, number: (book.layout.rowAt.get(key) ?? 0) + 1 };
    };
    if (!groupBy) rows.forEach((row) => push(refOf(row)));
    else {
      for (const group of groupRows(rows, groupBy)) {
        const open = !collapsed.has(group.key);
        out.push({ kind: "group", key: group.key, label: group.label, count: group.rows.length, open });
        if (open) group.rows.forEach((row) => push(refOf(row)));
      }
    }
    operatorRows.forEach(push);
    return { lines: out, flat: flatRows };
  }, [rows, operatorRows, groupBy, collapsed, book]);

  // A range belongs to the rows it was made on: drop it when filters, sorting or grouping change.
  const [rangeRows, setRangeRows] = useState(rows);
  if (rangeRows !== rows) {
    setRangeRows(rows);
    // The same rows in a new array (a width or height was saved to the address) keep the selection.
    if (rangeRows.length !== rows.length || rangeRows.some((row, i) => row !== rows[i])) setAnchor(null);
  }
  // A free tab (#855) has no participant rows: its range follows which tab rows are drawn in what order.
  const shownOrder = free ? flat.map((ref) => ref.key).join("|") : "";
  const [rangeOrder, setRangeOrder] = useState(shownOrder);
  if (rangeOrder !== shownOrder) {
    setRangeOrder(shownOrder);
    setAnchor(null);
  }

  const rowH = ROW_H[density];
  const frozenRows = groupBy ? 0 : Math.min(freeze.rows, flat.length);
  const frozenCols = Math.min(Math.max(freeze.cols, 0), columns.length);

  const offsets = useMemo(() => {
    const out: number[] = [];
    let y = 0;
    for (const line of lines) {
      out.push(y);
      y += line.kind === "group" ? GROUP_H : (dragHeights[line.ref.key] ?? heights[line.ref.key] ?? rowH);
    }
    out.push(y);
    return out;
  }, [lines, rowH, heights, dragHeights]);
  const lineOfRow = useMemo(() => {
    const map: number[] = [];
    lines.forEach((line, at) => {
      if (line.kind === "row") map[line.index] = at;
    });
    return map;
  }, [lines]);

  const windowed = port.height > 0;
  let from = frozenRows;
  let to = lines.length;
  if (windowed) {
    const top = port.top - OVERSCAN;
    const bottom = port.top + port.height + OVERSCAN;
    while (from < lines.length && offsets[from + 1] < top) from++;
    to = from;
    while (to < lines.length && offsets[to] < bottom) to++;
  }
  const padTop = offsets[from] - offsets[frozenRows];
  const padBottom = offsets[lines.length] - offsets[to];

  useEffect(() => {
    const el = sheet.current;
    if (!el) return;
    const step = OVERSCAN / 2;
    const read = () => {
      const top = Math.floor(el.scrollTop / step) * step;
      const height = el.clientHeight;
      setPort((before) => (before.top === top && before.height === height ? before : { top, height }));
    };
    read();
    el.addEventListener("scroll", read, { passive: true });
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(read);
    observer?.observe(el);
    return () => {
      el.removeEventListener("scroll", read);
      observer?.disconnect();
    };
  }, []);

  useLayoutEffect(() => {
    const height = head.current?.getBoundingClientRect().height;
    if (height && Math.round(height) !== headH) setHeadH(Math.round(height));
  }, [headH, density, columns.length]);

  const lastRow = flat.length - 1;
  const lastCol = columns.length - 1;
  const cur = { r: Math.min(active.r, Math.max(lastRow, 0)), c: Math.min(active.c, Math.max(lastCol, 0)) };
  const range: Range = anchor
    ? { top: Math.min(anchor.r, cur.r), bottom: Math.max(anchor.r, cur.r), left: Math.min(anchor.c, cur.c), right: Math.max(anchor.c, cur.c) }
    : { top: cur.r, bottom: cur.r, left: cur.c, right: cur.c };
  const multi = range.top !== range.bottom || range.left !== range.right;

  useEffect(() => {
    if (!focusAfterMove.current || editing) return;
    const cell = sheet.current?.querySelector<HTMLElement>(`[data-r="${cur.r}"][data-c="${cur.c}"]`);
    if (!cell) {
      const el = sheet.current;
      const at = lineOfRow[cur.r];
      if (el && at !== undefined) el.scrollTop = Math.max(0, offsets[at] - el.clientHeight / 2);
      return;
    }
    focusAfterMove.current = false;
    // The cell's hidden field takes the focus so a Hangul syllable typed next is composed there.
    (cell.querySelector<HTMLElement>(".sheet-catcher") ?? cell).focus({ preventScroll: true });
    cell.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  });

  useEffect(() => {
    if (!menu) return;
    const close = (event: MouseEvent) => {
      if (!(event.target as HTMLElement).closest(".sheet-menu")) setMenu(null);
    };
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [menu]);

  const say = useCallback((text: string) => {
    setNotice(text);
    editor.setNotice("");
  }, [editor]);

  function move(next: Cell, extend: boolean) {
    const target = { r: Math.max(0, Math.min(lastRow, next.r)), c: Math.max(0, Math.min(lastCol, next.c)) };
    if (extend) setAnchor((before) => before ?? cur);
    else setAnchor(null);
    setActive(target);
    focusAfterMove.current = true;
  }

  const refAt = (r: number) => flat[r];
  const keyOf = (r: number, c: number) => ({ rowKey: flat[r].key, colId: columns[c].id });
  const lockOf = (r: number, c: number) => editor.lockReason(flat[r].key, columns[c]);

  /** What the editor starts with: the formula or plain text, the name alone in the person cell. */
  function rawOf(r: number, c: number): string {
    const ref = flat[r];
    const column = columns[c];
    const pending = editor.overlay.get(cellKey(ref.key, column.id));
    if (pending !== undefined) return pending;
    if (column.id === "person" && ref.kind === "participant") return column.text(ref.row).replace(/^\d{2}\s+/, "");
    return book.raw(ref.key, column.id);
  }

  function startEdit(r: number, c: number, text?: string, bar = false) {
    if (flat.length === 0) return;
    const reason = lockOf(r, c);
    if (reason) {
      say(reason);
      return false;
    }
    const start = rawOf(r, c);
    setEditing({ r, c, text: text ?? start, bar, start, typed: text !== undefined && !bar });
    return true;
  }

  function commitEdit(next?: Cell) {
    if (!editing) return;
    const { r, c } = editing;
    const text = closeParens(editing.text);
    setEditing(null);
    const before = rawOf(r, c);
    if (text !== before) editor.commit([{ ...keyOf(r, c), text }], book);
    if (next) move(next, false);
    else focusAfterMove.current = true;
  }

  function cancelEdit() {
    setEditing(null);
    focusAfterMove.current = true;
  }

  function rangeCells(area: Range = range): { rowKey: string; colId: string; r: number; c: number }[] {
    const out = [];
    for (let r = area.top; r <= area.bottom; r++) for (let c = area.left; c <= area.right; c++) out.push({ ...keyOf(r, c), r, c });
    return out;
  }

  function displayOf(r: number, c: number): string {
    const ref = flat[r];
    const column = columns[c];
    const pending = editor.overlay.get(cellKey(ref.key, column.id));
    if (pending !== undefined) return pending;
    if (ref.kind === "operator" || isOperatorColumn(column.id)) return book.display(ref.key, column.id);
    return column.text(ref.row);
  }

  async function copy(cut = false) {
    const lines: string[] = [];
    const raw: string[][] = [];
    for (let r = range.top; r <= range.bottom; r++) {
      const shown: string[] = [];
      const typed: string[] = [];
      for (let c = range.left; c <= range.right; c++) {
        shown.push(clipboardCell(displayOf(r, c)));
        typed.push(rawOf(r, c));
      }
      lines.push(shown.join("\t"));
      raw.push(typed);
    }
    const text = lines.join("\n");
    clip.current = { text, raw, origin: { r: range.top, c: range.left }, cut };
    try {
      await navigator.clipboard.writeText(text);
      const size = `${range.bottom - range.top + 1}행 ${range.right - range.left + 1}열`;
      say(cut ? `${size}을 잘라냈어요.` : `${size}을 복사했어요.`);
    } catch {
      say("복사하지 못했어요. 브라우저가 클립보드를 막았을 수 있어요.");
    }
    if (cut) clearValues();
  }

  function clearValues() {
    const writes: CellWrite[] = [];
    let skipped = false;
    for (const cell of rangeCells()) {
      const held = flat[cell.r].kind === "operator" || isOperatorColumn(cell.colId) || cell.colId === "operationMemo";
      if (!held) {
        if (!lockOf(cell.r, cell.c)) skipped = true;
        continue;
      }
      if (lockOf(cell.r, cell.c)) continue;
      writes.push({ rowKey: cell.rowKey, colId: cell.colId, text: "" });
    }
    if (writes.length > 0) editor.commit(writes, book);
    if (skipped) say("참가자 답은 지우지 않았어요. 고치려면 칸에 새 값을 적어 주세요.");
  }

  function paste(text: string) {
    let grid = parseClipboard(text);
    // Our own copy keeps formulas, moved to where they land; a cut keeps its references, as in Sheets.
    if (clip.current && clip.current.text === text) {
      const { raw, origin, cut } = clip.current;
      grid = raw.map((line, dr) =>
        line.map((value, dc) => {
          if (cut || !value.startsWith("=")) return value;
          const from = { r: origin.r + dr, c: origin.c + dc };
          return shiftFormula(value, cur.c + dc - from.c, rowNumber(cur.r + dr) - rowNumber(from.r));
        }),
      );
    }
    const single = grid.length === 1 && grid[0].length === 1;
    const area = single && multi ? range : { top: cur.r, left: cur.c, bottom: cur.r + grid.length - 1, right: cur.c + Math.max(...grid.map((line) => line.length)) - 1 };
    const writes: CellWrite[] = [];
    let clipped = false;
    for (let r = area.top; r <= area.bottom; r++) {
      for (let c = area.left; c <= area.right; c++) {
        if (r > lastRow || c > lastCol) {
          clipped = true;
          continue;
        }
        const value = single ? grid[0][0] : grid[r - area.top]?.[c - area.left];
        if (value === undefined || lockOf(r, c)) continue;
        writes.push({ ...keyOf(r, c), text: value });
      }
    }
    if (writes.length > 0) editor.commit(writes, book);
    setAnchor(single && multi ? anchor : { r: area.top, c: area.left });
    setActive({ r: Math.min(area.bottom, lastRow), c: Math.min(area.right, lastCol) });
    if (clipped) say("표 밖으로 넘친 칸은 붙이지 않았어요. 아래에 행을 더한 뒤 다시 붙여 주세요.");
  }

  /** Fixed row number (0-based) of a drawn row, for moving formulas. */
  function rowNumber(r: number): number {
    const ref = flat[Math.min(r, lastRow)];
    return ref ? ref.number - 1 + Math.max(0, r - lastRow) : r;
  }

  function fillTo(source: Range, target: Range) {
    const writes: CellWrite[] = [];
    const down = target.bottom > source.bottom || target.top < source.top;
    if (down) {
      const upward = target.top < source.top;
      for (let c = source.left; c <= source.right; c++) {
        const values = [];
        for (let r = source.top; r <= source.bottom; r++) values.push(rawOf(r, c));
        const targets = upward ? range_(target.top, source.top - 1).reverse() : range_(source.bottom + 1, target.bottom);
        const series = fillSeries(upward ? [...values].reverse() : values, targets.length);
        targets.forEach((r, i) => {
          if (lockOf(r, c)) return;
          const fromR = upward ? source.bottom - (i % values.length) : source.top + (i % values.length);
          const value = series[i].startsWith("=") ? shiftFormula(rawOf(fromR, c), 0, rowNumber(r) - rowNumber(fromR)) : series[i];
          writes.push({ ...keyOf(r, c), text: value });
        });
      }
    } else {
      const leftward = target.left < source.left;
      for (let r = source.top; r <= source.bottom; r++) {
        const values = [];
        for (let c = source.left; c <= source.right; c++) values.push(rawOf(r, c));
        const targets = leftward ? range_(target.left, source.left - 1).reverse() : range_(source.right + 1, target.right);
        const series = fillSeries(leftward ? [...values].reverse() : values, targets.length);
        targets.forEach((c, i) => {
          if (lockOf(r, c)) return;
          const fromC = leftward ? source.right - (i % values.length) : source.left + (i % values.length);
          const value = series[i].startsWith("=") ? shiftFormula(rawOf(r, fromC), c - fromC, 0) : series[i];
          writes.push({ ...keyOf(r, c), text: value });
        });
      }
    }
    if (writes.length > 0) editor.commit(writes, book);
    setAnchor({ r: target.top, c: target.left });
    setActive({ r: target.bottom, c: target.right });
  }

  function formatRange(patch: CellFormat | null) {
    // The format tools are dimmed without write access; the shortcuts do nothing too (#761).
    if (!editor.mayWrite) return;
    editor.formatCells(rangeCells(), patch);
  }

  const activeFormat = flat.length > 0 && columns.length > 0 ? book.format(flat[cur.r].key, columns[cur.c].id) : undefined;
  function toggle(flag: "b" | "i" | "s" | "u") {
    formatRange({ [flag]: !activeFormat?.[flag] });
  }

  /**
   * Ctrl+arrow, as in Sheets: inside a run of filled cells to its last one, otherwise to the next
   * filled cell, or to the edge of the sheet when there is none.
   */
  function jump(dr: number, dc: number): Cell {
    const filled = (r: number, c: number) => displayOf(r, c).trim() !== "";
    const inside = (r: number, c: number) => r >= 0 && r <= lastRow && c >= 0 && c <= lastCol;
    let r = cur.r + dr;
    let c = cur.c + dc;
    if (!inside(r, c)) return cur;
    if (filled(cur.r, cur.c) && filled(r, c)) {
      while (inside(r + dr, c + dc) && filled(r + dr, c + dc)) {
        r += dr;
        c += dc;
      }
      return { r, c };
    }
    while (inside(r + dr, c + dc) && !filled(r, c)) {
      r += dr;
      c += dc;
    }
    return { r, c };
  }

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (flat.length === 0 || columns.length === 0) return;
    // Keys belong to the cells; the toolbar, the formula bar, headers and the editor handle their own.
    const target = event.target as HTMLElement;
    if (!target.closest("tbody") || target.closest(".sheet-editor, .sheet-menu")) return;
    // An IME key press (keyCode 229) starts a composition in the cell's field, which opens the editor.
    if (composing(event) || echo(event)) return;
    const ctrl = event.ctrlKey || event.metaKey;
    const extend = event.shiftKey;
    const key = event.key;
    const keys: Record<string, () => void> = {
      ArrowUp: () => move(ctrl ? jump(-1, 0) : { r: cur.r - 1, c: cur.c }, extend),
      ArrowDown: () => move(ctrl ? jump(1, 0) : { r: cur.r + 1, c: cur.c }, extend),
      ArrowLeft: () => move(ctrl ? jump(0, -1) : { r: cur.r, c: cur.c - 1 }, extend),
      ArrowRight: () => move(ctrl ? jump(0, 1) : { r: cur.r, c: cur.c + 1 }, extend),
      PageUp: () => move({ r: cur.r - PAGE_STEP, c: cur.c }, extend),
      PageDown: () => move({ r: cur.r + PAGE_STEP, c: cur.c }, extend),
      Home: () => move({ r: ctrl ? 0 : cur.r, c: 0 }, extend),
      End: () => move({ r: ctrl ? lastRow : cur.r, c: lastCol }, extend),
      Tab: () => move({ r: cur.r, c: cur.c + (extend ? -1 : 1) }, false),
    };
    if (keys[key]) {
      event.preventDefault();
      keys[key]();
      return;
    }
    if (ctrl) {
      const lower = key.toLowerCase();
      const actions: Record<string, () => void> = {
        c: () => void copy(),
        x: () => void copy(true),
        a: () => {
          setAnchor({ r: 0, c: 0 });
          setActive({ r: lastRow, c: lastCol });
        },
        z: () => (event.shiftKey ? editor.redo(book) : editor.undo(book)),
        y: () => editor.redo(book),
        b: () => toggle("b"),
        i: () => toggle("i"),
        u: () => toggle("u"),
        d: () => range.bottom > range.top && fillTo({ ...range, bottom: range.top }, range),
        r: () => range.right > range.left && fillTo({ ...range, right: range.left }, range),
      };
      if (actions[lower]) {
        event.preventDefault();
        actions[lower]();
      }
      return;
    }
    if (key === "Enter" || key === "F2") {
      if ((event.target as HTMLElement).closest("a,button")) return;
      event.preventDefault();
      if (lockOf(cur.r, cur.c)) {
        const ref = refAt(cur.r);
        if (key === "Enter" && ref.kind === "participant") onOpen(ref.row);
        else say(lockOf(cur.r, cur.c)!);
        return;
      }
      startEdit(cur.r, cur.c);
      return;
    }
    if (key === "Delete" || key === "Backspace") {
      event.preventDefault();
      clearValues();
      return;
    }
    if (key === "Escape") {
      setAnchor(null);
      return;
    }
    // E opens the 운영 정보 drawer for the active row (#337) when the cell cannot take text.
    const ref = refAt(cur.r);
    if (onEdit && key.toLowerCase() === "e" && ref.kind === "participant" && lockOf(cur.r, cur.c)) {
      event.preventDefault();
      onEdit(ref.row);
      return;
    }
    // Typing starts editing with the typed character, as in Sheets.
    if (key.length === 1 && !event.altKey) {
      if (lockOf(cur.r, cur.c)) {
        say(lockOf(cur.r, cur.c)!);
        return;
      }
      event.preventDefault();
      startEdit(cur.r, cur.c, key);
    }
  }

  function onPaste(event: ReactClipboardEvent<HTMLElement>) {
    if (editing || !(event.target as HTMLElement).closest("tbody")) return;
    event.preventDefault();
    paste(event.clipboardData.getData("text/plain"));
  }

  function width(column: ColumnDef): number {
    return dragWidths[column.id] ?? widths[column.id] ?? defaultWidth(column);
  }

  /** The columns a size change on `column` covers: the selected whole columns when it is one of them. */
  function columnsFor(column: ColumnDef): ColumnDef[] {
    const c = columns.indexOf(column);
    const whole = range.top === 0 && range.bottom === lastRow;
    return whole && c >= range.left && c <= range.right ? columns.slice(range.left, range.right + 1) : [column];
  }

  /** The rows a size change on row `index` covers: the selected whole rows when it is one of them. */
  function rowsFor(index: number): SheetRowRef[] {
    const whole = range.left === 0 && range.right === lastCol;
    const at = whole && index >= range.top && index <= range.bottom ? range_(range.top, range.bottom) : [index];
    return at.map((i) => flat[i]).filter(Boolean);
  }

  function rowHeight(ref: SheetRowRef): number {
    return dragHeights[ref.key] ?? heights[ref.key] ?? rowH;
  }

  function startResize(column: ColumnDef, event: ReactPointerEvent<HTMLSpanElement>) {
    event.preventDefault();
    event.stopPropagation();
    const startX = event.clientX;
    const startWidth = width(column);
    const targets = columnsFor(column);
    let latest = startWidth;
    const onMoveEvent = (moveEvent: PointerEvent) => {
      latest = clampWidth(startWidth + moveEvent.clientX - startX);
      setDragWidths((before) => ({ ...before, ...Object.fromEntries(targets.map((target) => [target.id, latest])) }));
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMoveEvent);
      window.removeEventListener("pointerup", onUp);
      setDragWidths((before) => {
        const next = { ...before };
        for (const target of targets) delete next[target.id];
        return next;
      });
      if (latest === startWidth) return;
      if (targets.length === 1) onResize(column.id, latest);
      else onResizeColumns(Object.fromEntries(targets.map((target) => [target.id, latest])));
    };
    window.addEventListener("pointermove", onMoveEvent);
    window.addEventListener("pointerup", onUp);
  }

  /** Dragging a row number's lower edge sets that row, or every selected row, to one height. */
  function startRowResize(index: number, event: ReactPointerEvent<HTMLSpanElement>) {
    event.preventDefault();
    event.stopPropagation();
    const ref = flat[index];
    if (!ref) return;
    const startY = event.clientY;
    const startHeight = rowHeight(ref);
    const targets = rowsFor(index);
    let latest = startHeight;
    const onMoveEvent = (moveEvent: PointerEvent) => {
      latest = clampHeight(startHeight + moveEvent.clientY - startY);
      setDragHeights((before) => ({ ...before, ...Object.fromEntries(targets.map((target) => [target.key, latest])) }));
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMoveEvent);
      window.removeEventListener("pointerup", onUp);
      setDragHeights((before) => {
        const next = { ...before };
        for (const target of targets) delete next[target.key];
        return next;
      });
      if (latest !== startHeight) onResizeRows(Object.fromEntries(targets.map((target) => [target.key, latest])));
    };
    window.addEventListener("pointermove", onMoveEvent);
    window.addEventListener("pointerup", onUp);
  }

  /** Double click on a column edge: as wide as the longest cell or header, for every selected column. */
  function fitColumns(column: ColumnDef) {
    const measure = textMeasure(sheet.current?.querySelector("tbody td") ?? sheet.current);
    const next: Record<string, number> = {};
    for (const target of columnsFor(column)) {
      const texts = flat.map((ref) => shownText(book, ref, target));
      next[target.id] = fitWidth(texts, free ? columnLetter(columns.indexOf(target)) : target.label, measure, target.type === "person" ? 44 : 0);
    }
    onResizeColumns(next);
  }

  /** Double click on a row number's lower edge: tall enough for its lines, for every selected row. */
  function fitRows(index: number) {
    const measure = textMeasure(sheet.current?.querySelector("tbody td") ?? sheet.current);
    const next: Record<string, number> = {};
    for (const ref of rowsFor(index)) {
      next[ref.key] = fitHeight(
        columns.map((column) => ({ text: shownText(book, ref, column), width: width(column) })),
        measure,
      );
    }
    onResizeRows(next);
  }

  function startFill(event: ReactPointerEvent<HTMLSpanElement>) {
    event.preventDefault();
    event.stopPropagation();
    const source = range;
    let target: Range = source;
    const onMoveEvent = (moveEvent: PointerEvent) => {
      const el = document.elementFromPoint(moveEvent.clientX, moveEvent.clientY)?.closest<HTMLElement>("[data-r]");
      if (!el) return;
      const r = Number(el.dataset.r);
      const c = Number(el.dataset.c);
      const dRow = r > source.bottom ? r - source.bottom : r < source.top ? r - source.top : 0;
      const dCol = c > source.right ? c - source.right : c < source.left ? c - source.left : 0;
      if (Math.abs(dRow) >= Math.abs(dCol)) target = { ...source, top: Math.min(source.top, r), bottom: Math.max(source.bottom, r) };
      else target = { ...source, left: Math.min(source.left, c), right: Math.max(source.right, c) };
      setFill(target);
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMoveEvent);
      window.removeEventListener("pointerup", onUp);
      setFill(null);
      if (target !== source) fillTo(source, target);
    };
    window.addEventListener("pointermove", onMoveEvent);
    window.addEventListener("pointerup", onUp);
  }

  /** Dragging from a cell selects the rectangle up to the cell under the pointer, as in Sheets (#843). */
  function startDrag(start: Cell) {
    let last = start;
    let moved = false;
    const onMoveEvent = (moveEvent: MouseEvent) => {
      if ((moveEvent.buttons & 1) === 0) {
        onUp();
        return;
      }
      const scroller = sheet.current;
      if (!scroller) return;
      // Past the edge of the sheet, keep scrolling so the range can grow beyond what is shown.
      const box = scroller.getBoundingClientRect();
      if (moveEvent.clientY > box.bottom - 16) scroller.scrollTop += 24;
      else if (moveEvent.clientY < box.top + headH) scroller.scrollTop -= 24;
      if (moveEvent.clientX > box.right - 16) scroller.scrollLeft += 24;
      else if (moveEvent.clientX < box.left + GUTTER) scroller.scrollLeft -= 24;
      const el = document.elementFromPoint(moveEvent.clientX, moveEvent.clientY)?.closest<HTMLElement>("tbody [data-r]");
      if (!el || !scroller.contains(el)) return;
      const r = Number(el.dataset.r);
      const c = Number(el.dataset.c);
      if (r === last.r && c === last.c) return;
      last = { r, c };
      moved = true;
      setAnchor(r === start.r && c === start.c ? null : start);
      setActive({ r, c });
      // The typing field lives in the active cell, so it moves with the pointer; the focus follows it
      // or it would drop to the page and Ctrl+C would never reach the sheet.
      focusAfterMove.current = true;
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMoveEvent);
      window.removeEventListener("mouseup", onUp);
      if (!moved) return;
      // A drag that ends on a name is a selection, not a click on its link.
      const swallow = (click: MouseEvent) => {
        click.preventDefault();
        click.stopPropagation();
      };
      window.addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 0);
    };
    window.addEventListener("mousemove", onMoveEvent);
    window.addEventListener("mouseup", onUp);
  }

  /**
   * The editor's keys. While a syllable is composed the IME owns Enter, Tab and the arrows; the key
   * is remembered and replayed once the syllable is committed, and a second, plain copy of the same
   * key that some browsers send right after is swallowed, so a key never commits or moves twice.
   */
  const ime = useRef<{ pending: ImeKey | null; done: { name: string; at: number } | null }>({ pending: null, done: null });
  function editAction(name: string, shift: boolean, alt: boolean, ctrl: boolean): (() => void) | null {
    if (!editing) return null;
    if ((name === "Enter" || name === "NumpadEnter") && !alt) return () => commitEdit({ r: cur.r + (shift ? -1 : 1), c: cur.c });
    if (name === "Tab") return () => commitEdit({ r: cur.r, c: cur.c + (shift ? -1 : 1) });
    // Typed straight into a cell, the arrows commit and move; a formula keeps them for its text.
    const step = ARROWS[name];
    if (step && editing.typed && !editing.text.startsWith("=") && !shift && !alt && !ctrl) return () => commitEdit({ r: cur.r + step[0], c: cur.c + step[1] });
    return null;
  }
  const replay = useRef<(key: ImeKey) => void>(() => {});
  useLayoutEffect(() => {
    replay.current = (key) => editAction(key.name, key.shift, false, false)?.();
  });
  /** The plain repeat of a key already replayed after a composition; it may land on the next cell. */
  function echo(event: KeyboardEvent<HTMLElement>): boolean {
    const done = ime.current.done;
    ime.current.done = null;
    if (!done || done.name !== event.key || !justNow(done.at)) return false;
    event.preventDefault();
    return true;
  }
  function editKey(event: KeyboardEvent<HTMLTextAreaElement>) {
    const native = event.nativeEvent;
    if (composing(event)) {
      if (editAction(native.code, event.shiftKey, event.altKey, event.ctrlKey || event.metaKey)) ime.current.pending = { name: native.code, shift: event.shiftKey };
      return;
    }
    if (echo(event)) return;
    ime.current.pending = null;
    if (event.key === "Escape") {
      event.preventDefault();
      cancelEdit();
      return;
    }
    const action = editAction(event.key, event.shiftKey, event.altKey, event.ctrlKey || event.metaKey);
    if (!action) return;
    event.preventDefault();
    action();
  }
  const onCompositionStart = useCallback(() => {
    ime.current.pending = null;
    ime.current.done = null;
  }, []);
  const onCompositionEnd = useCallback(() => {
    const key = ime.current.pending;
    if (!key) return;
    // After the browser's last input event, so the committed syllable is in the text.
    setTimeout(() => {
      if (ime.current.pending !== key) return;
      ime.current.pending = null;
      replay.current(key);
      ime.current.done = { name: key.name === "NumpadEnter" ? "Enter" : key.name, at: performance.now() };
    }, 0);
  }, []);

  // --- Pointing (#946): clicking cells, ranges and columns into the formula being typed. ---

  /** The formula typed on another tab while this one is open, shown in this tab's formula bar. */
  const remote = pointing?.draft && pointing.draft.home !== pointing.tabKey ? pointing.draft : null;
  const tabKey = pointing?.tabKey ?? "";
  /** The formula being typed that this sheet points into, if any. */
  const live = editing?.text.startsWith("=") ? { text: editing.text, point: editing.point ?? null } : remote ? { text: remote.text, point: remote.point } : null;
  const latest = useRef({ editing, remote });
  const gone = useRef(false);
  useLayoutEffect(() => {
    latest.current = { editing, remote };
  });
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
    };
  }, []);

  /** The caret in the editor the formula is typed in. */
  function caretIn(text: string): number {
    const el = document.activeElement;
    if ((el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) && el.matches(".sheet-editor, .sheet-bar__input")) return el.selectionStart ?? text.length;
    return text.length;
  }

  /** The reference from one cell (or column) to another, with this tab's name when the formula is another tab's. */
  function refText(from: PointFrom, to: PointFrom): string {
    const prefix = remote && pointing ? `${quoteSheet(pointing.tabName)}!` : "";
    const left = Math.min(from.c, to.c);
    const right = Math.max(from.c, to.c);
    if (from.r === null || to.r === null) return `${prefix}${columnLetter(left)}:${columnLetter(right)}`;
    if (from.r === to.r && from.c === to.c) return prefix + address(to.c, rowNumber(to.r));
    const a = rowNumber(from.r);
    const b = rowNumber(to.r);
    return `${prefix}${address(left, Math.min(a, b))}:${address(right, Math.max(a, b))}`;
  }

  /**
   * Puts the reference from `from` to `to` into the formula being typed: in place of the one a
   * click just put there, or at the caret where a reference can go. `drag` replaces the pointed
   * reference whatever the caret, while a range is dragged out. False when nothing went in.
   */
  function pointTo(from: PointFrom, to: PointFrom, drag = false): boolean {
    const { editing: typed, remote: away } = latest.current;
    const base = typed ?? away;
    if (!base || !base.text.startsWith("=")) return false;
    const point = base.point ?? null;
    // A reference put in a moment ago, before the editor drew it, counts with its caret after it.
    const caret = drag && point ? point.end : (caretAfter.current ?? caretIn(base.text));
    const next = pointRef(base.text, caret, refText(from, to), point);
    if (!next) return false;
    const pointed: Point = { ...next.pointed, from, tab: tabKey };
    caretAfter.current = pointed.end;
    if (typed) {
      const after = { ...typed, text: next.text, point: pointed };
      latest.current = { editing: after, remote: null };
      setEditing(after);
    } else if (away && pointing) {
      const after = { ...away, text: next.text, point: pointed, caret: pointed.end };
      latest.current = { editing: null, remote: after };
      pointing.setDraft(after);
    }
    return true;
  }

  /** Where a shift+click stretches the pointed reference from. */
  function pointStart(to: PointFrom, extend: boolean): PointFrom {
    const point = (latest.current.editing ?? latest.current.remote)?.point;
    if (extend && point && point.tab === tabKey && (point.from.r === null) === (to.r === null)) return point.from;
    return to;
  }

  /** Dragging after clicking a cell into a formula stretches the reference to a range (D9:D12). */
  function startPointDrag(start: Cell) {
    let last = start;
    const onMoveEvent = (moveEvent: MouseEvent) => {
      if ((moveEvent.buttons & 1) === 0) {
        onUp();
        return;
      }
      const el = document.elementFromPoint(moveEvent.clientX, moveEvent.clientY)?.closest<HTMLElement>("tbody [data-r]");
      if (!el || !sheet.current?.contains(el)) return;
      const r = Number(el.dataset.r);
      const c = Number(el.dataset.c);
      if (r === last.r && c === last.c) return;
      last = { r, c };
      pointTo(start, { r, c }, true);
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMoveEvent);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMoveEvent);
    window.addEventListener("mouseup", onUp);
  }

  /** Dragging from a row number selects whole rows down or up to the row under the pointer. */
  function startRowDrag(start: number) {
    const onMoveEvent = (moveEvent: MouseEvent) => {
      if ((moveEvent.buttons & 1) === 0) {
        onUp();
        return;
      }
      const scroller = sheet.current;
      if (!scroller) return;
      const box = scroller.getBoundingClientRect();
      if (moveEvent.clientY > box.bottom - 16) scroller.scrollTop += 24;
      else if (moveEvent.clientY < box.top + headH) scroller.scrollTop -= 24;
      const el = document.elementFromPoint(moveEvent.clientX, moveEvent.clientY)?.closest<HTMLElement>("tbody tr[data-row]");
      if (!el || !scroller.contains(el)) return;
      const r = Number(el.dataset.row);
      setAnchor({ r: start, c: 0 });
      setActive({ r, c: lastCol });
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMoveEvent);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMoveEvent);
    window.addEventListener("mouseup", onUp);
  }

  // The caret goes right after a reference clicked into the editor, which keeps the focus.
  useLayoutEffect(() => {
    const at = caretAfter.current;
    if (at === null) return;
    if (!editing && !remote) {
      caretAfter.current = null;
      return;
    }
    const el = editing && !editing.bar ? sheet.current?.querySelector<HTMLTextAreaElement>(".sheet-editor") : barInput.current;
    if (!el) return;
    caretAfter.current = null;
    if (document.activeElement !== el) el.focus({ preventScroll: true });
    el.setSelectionRange(at, at);
  });

  // A formula typed on another tab is typed on in this tab's formula bar.
  const remoteOn = !!remote;
  useLayoutEffect(() => {
    if (!remoteOn || !latest.current.remote) return;
    caretAfter.current = latest.current.remote.caret;
    barInput.current?.focus({ preventScroll: true });
    barInput.current?.setSelectionRange(caretAfter.current, caretAfter.current);
    caretAfter.current = null;
  }, [remoteOn]);

  function restoreDraft(r: number, c: number, draft: FormulaDraft) {
    if (draft.end === "commit") move({ r: r + 1, c }, false);
    else if (draft.end === "cancel") move({ r, c }, false);
    else {
      setAnchor(null);
      setActive({ r, c });
      setEditing({ r, c, text: draft.text, bar: draft.bar, start: draft.start, point: draft.point });
    }
  }

  // Back on the tab of a formula typed elsewhere: it goes back in its cell, saved or dropped if asked.
  const homeDraft = pointing?.draft && pointing.draft.home === pointing.tabKey ? pointing.draft : null;
  useLayoutEffect(() => {
    if (!homeDraft || !pointing) return;
    pointing.setDraft(null);
    const r = flat.findIndex((ref) => ref.key === homeDraft.rowKey);
    const c = columns.findIndex((column) => column.id === homeDraft.colId);
    if (r < 0 || c < 0) return;
    const saved = closeParens(homeDraft.text);
    if (homeDraft.end === "commit" && saved !== rawOf(r, c)) editor.commit([{ ...keyOf(r, c), text: saved }], book);
    if (!homeDraft.end) caretAfter.current = homeDraft.caret;
    // The draft comes back once, from another tab's event; its cell is found only now that this tab is drawn.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    restoreDraft(r, c, homeDraft);
    // Only when a draft comes back; the rest is read as it is then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [homeDraft]);

  // The formula typed here right now, for the tab bar to carry over to another tab.
  useLayoutEffect(() => {
    if (!pointing) return;
    pointing.offer(
      editing && editing.text.startsWith("=") && flat[editing.r] && columns[editing.c]
        ? {
            home: tabKey,
            rowKey: flat[editing.r].key,
            colId: columns[editing.c].id,
            text: editing.text,
            start: editing.start,
            bar: editing.bar,
            caret: editing.text.length,
            point: editing.point ?? null,
          }
        : null,
    );
  });

  // The references of the formula being typed, coloured, drawn on the cells of this tab (#946).
  const refMarks = useMemo(() => {
    if (!live) return null;
    const marks = formulaRefs(live.text);
    return marks.length > 0 ? { marks, colors: refColorIndexes(marks) } : null;
  }, [live?.text]); // eslint-disable-line react-hooks/exhaustive-deps
  const livePoint = live?.point ?? null;
  const rowMarks = useMemo(() => {
    const out = new Map<number, CellMark[]>();
    if (!refMarks || flat.length === 0) return out;
    const tabName = (pointing?.tabName ?? "").toLowerCase();
    refMarks.marks.forEach((mark: RefMark, at) => {
      const here = mark.sheet === undefined ? !remote : mark.sheet.toLowerCase() === tabName;
      if (!here || mark.c1 > columns.length - 1) return;
      const color = REF_COLORS[refMarks.colors[at]];
      const isPointed = !!livePoint && livePoint.start === mark.start && livePoint.end === mark.end;
      const c2 = Math.min(mark.c2, columns.length - 1);
      flat.forEach((ref, index) => {
        const n = ref.number - 1;
        if (mark.r1 !== null && (n < mark.r1 || n > mark.r2!)) return;
        const cell: CellMark = {
          c1: mark.c1,
          c2,
          top: mark.r1 === null ? index === 0 : n === mark.r1,
          bottom: mark.r1 === null ? index === flat.length - 1 : n === mark.r2,
          color,
          pointing: isPointed,
        };
        const list = out.get(index);
        if (list) list.push(cell);
        else out.set(index, [cell]);
      });
    });
    return out;
  }, [refMarks, livePoint, flat, columns.length, remote, pointing?.tabName]);

  // Stable handlers so a memoized row re-renders only when its own cells change.
  type Handlers = {
    pick: (r: number, c: number, extend: boolean, event: ReactMouseEvent) => void;
    pickRow: (index: number, extend: boolean) => void;
    open: (r: number, c: number) => void;
    type: (r: number, c: number, text: string) => void;
  };
  const handlers = useRef<Handlers>({ pick: () => {}, pickRow: () => {}, open: () => {}, type: () => {} });
  useLayoutEffect(() => {
    handlers.current.pick = (r, c, extend, event) => {
      // While a formula is typed, a click puts the cell's address in it, or moves the one it just put there (#946).
      if ((editing || remote) && !(editing && editing.r === r && editing.c === c) && pointTo(pointStart({ r, c }, extend), { r, c })) {
        event.preventDefault();
        if (event.type === "mousedown") {
          swallowNextClick();
          if (!extend && (event.currentTarget as HTMLElement).dataset.r !== undefined) startPointDrag({ r, c });
        }
        return;
      }
      if (remote) pointing?.commitDraft();
      if (editing) commitEdit();
      setMenu(null);
      if (extend) setAnchor((before) => before ?? cur);
      else setAnchor(null);
      setActive({ r, c });
      // A press on a cell (not on the row numbers, not a right click) drags out a range.
      if (!extend && event.type === "mousedown" && (event.currentTarget as HTMLElement).dataset.r !== undefined) startDrag({ r, c });
    };
    // A row number selects the whole row; Shift extends from the row where the last selection began.
    handlers.current.pickRow = (index, extend) => {
      if (editing) commitEdit();
      setMenu(null);
      const wholeRows = !!anchor && anchor.c === 0 && cur.c === lastCol;
      setAnchor({ r: extend ? (wholeRows ? anchor.r : cur.r) : index, c: 0 });
      setActive({ r: index, c: lastCol });
      if (!extend) startRowDrag(index);
    };
    handlers.current.open = (r, c) => {
      // A double click while pointing is two clicks into the formula, not a new edit.
      if (remote || editing?.text.startsWith("=")) return;
      if (!lockOf(r, c)) {
        startEdit(r, c);
        return;
      }
      const ref = refAt(r);
      if (ref.kind === "participant") onOpen(ref.row);
    };
    // Text arriving in a selected cell's field (an IME composition, or input no key press announced).
    handlers.current.type = (r, c, text) => {
      if (editing) return;
      startEdit(r, c, text);
    };
  });
  const pick = useCallback((r: number, c: number, extend: boolean, event: ReactMouseEvent) => handlers.current.pick(r, c, extend, event), []);
  const pickRow = useCallback((index: number, extend: boolean) => handlers.current.pickRow(index, extend), []);
  const open = useCallback((r: number, c: number) => handlers.current.open(r, c), []);
  const type = useCallback((r: number, c: number, text: string) => handlers.current.type(r, c, text), []);
  const menuAt = useCallback((kind: "row" | "cell", r: number, c: number, event: ReactMouseEvent) => {
    event.preventDefault();
    setMenu({ kind, r, c, x: event.clientX, y: event.clientY });
  }, []);

  // Frozen columns stay put at these offsets from the row numbers.
  const lefts: number[] = [];
  {
    let x = GUTTER;
    columns.forEach((column, c) => {
      lefts.push(x);
      if (c < frozenCols) x += width(column);
    });
  }
  const frozenStyle = (c: number) => (c < frozenCols ? { left: lefts[c] } : undefined);
  const frozenRight = frozenCols > 0 ? lefts[frozenCols - 1] + width(columns[frozenCols - 1]) : GUTTER;

  const total = GUTTER + columns.reduce((sum, column) => sum + width(column), 0);
  const activeRef = flat[cur.r];
  const activeColumn = columns[cur.c];
  const barText = editing ? editing.text : remote ? remote.text : flat.length > 0 && activeColumn ? rawOf(cur.r, cur.c) : "";
  const barLocked = remote ? null : flat.length === 0 || !activeColumn ? "칸을 골라 주세요." : lockOf(cur.r, cur.c);
  const barColors = refMarks && (remote || editing?.bar) ? refMarks : null;
  const shownNotice = editor.notice || notice;

  const fillArea = fill ?? null;

  function renderRow(line: Extract<Line, { kind: "row" }>, frozenAt: number | null) {
    const { ref, index } = line;
    const inRange = index >= range.top && index <= range.bottom;
    return (
      <SheetLine
        key={`${index}:${ref.key}`}
        refRow={ref}
        index={index}
        columns={columns}
        eventId={eventId}
        book={book}
        overlay={editor.overlay}
        lefts={lefts}
        frozenCols={frozenCols}
        height={dragHeights[ref.key] ?? heights[ref.key] ?? null}
        stickyTop={frozenAt === null ? null : headH + offsets[frozenAt]}
        activeC={cur.r === index ? cur.c : -1}
        selLeft={(multi || fillArea) && inRange ? range.left : -1}
        selRight={(multi || fillArea) && inRange ? range.right : -1}
        selEdge={multi && inRange ? (index === range.top ? 1 : 0) | (index === range.bottom ? 2 : 0) : 0}
        fillCols={fillArea && index >= fillArea.top && index <= fillArea.bottom ? [fillArea.left, fillArea.right] : null}
        handleC={!editing && editor.mayWrite && index === range.bottom ? range.right : -1}
        editing={editing && editing.r === index && !editing.bar ? editing : null}
        choices={editing && editing.r === index ? editor.choicesFor(columns[editing.c]) : null}
        marks={rowMarks.get(index) ?? NO_MARKS}
        colors={editing && editing.r === index && !editing.bar ? refMarks : null}
        onPick={pick}
        onPickRow={pickRow}
        onRowResize={startRowResize}
        onRowFit={fitRows}
        onOpen={open}
        onMenu={menuAt}
        onFillStart={startFill}
        onEditChange={(text) => setEditing((before) => (before ? { ...before, text, point: null } : before))}
        onType={type}
        onCompositionStart={onCompositionStart}
        onCompositionEnd={onCompositionEnd}
        onEditKey={editKey}
        onEditBlur={() => {
          // A click on another cell commits through pick; a click elsewhere commits here.
          setTimeout(() => {
            if (!gone.current && !sheet.current?.contains(document.activeElement)) commitEdit();
          }, 0);
        }}
        onChoose={(text) => {
          setEditing(null);
          editor.commit([{ ...keyOf(index, cur.c), text }], book);
          move({ r: index + 1, c: cur.c }, false);
        }}
      />
    );
  }

  const frozenLines = lines.slice(0, frozenRows).filter((line): line is Extract<Line, { kind: "row" }> => line.kind === "row");

  return (
    <div className={free ? "sheet sheet--free" : "sheet"} onKeyDown={onKeyDown} onPaste={onPaste}>
      <div className="sheet-toolbar" role="toolbar" aria-label="편집 도구">
        <ToolButton label="실행 취소 (Ctrl+Z)" disabled={!editor.canUndo} onClick={() => editor.undo(book)}>
          ↶
        </ToolButton>
        <ToolButton label="다시 실행 (Ctrl+Y)" disabled={!editor.canRedo} onClick={() => editor.redo(book)}>
          ↷
        </ToolButton>
        <span className="sheet-toolbar__sep" aria-hidden="true" />
        <ToolButton label="굵게 (Ctrl+B)" disabled={!editor.mayWrite} pressed={!!activeFormat?.b} onClick={() => toggle("b")}>
          <b>B</b>
        </ToolButton>
        <ToolButton label="기울임 (Ctrl+I)" disabled={!editor.mayWrite} pressed={!!activeFormat?.i} onClick={() => toggle("i")}>
          <i>I</i>
        </ToolButton>
        <ToolButton label="밑줄 (Ctrl+U)" disabled={!editor.mayWrite} pressed={!!activeFormat?.u} onClick={() => toggle("u")}>
          <u>U</u>
        </ToolButton>
        <ToolButton label="취소선" disabled={!editor.mayWrite} pressed={!!activeFormat?.s} onClick={() => toggle("s")}>
          <s>S</s>
        </ToolButton>
        <Palette label="글자 색" disabled={!editor.mayWrite} icon="A" colors={COLORS} current={activeFormat?.color} onPick={(color) => formatRange({ color: color ?? undefined })} />
        <Palette label="채우기 색" disabled={!editor.mayWrite} icon="▧" colors={FILLS} current={activeFormat?.fill} onPick={(fill) => formatRange({ fill: fill ?? undefined })} />
        <span className="sheet-toolbar__sep" aria-hidden="true" />
        {(["left", "center", "right"] as const).map((align) => (
          <ToolButton
            key={align}
            disabled={!editor.mayWrite}
            label={{ left: "왼쪽 맞춤", center: "가운데 맞춤", right: "오른쪽 맞춤" }[align]}
            pressed={activeFormat?.align === align}
            onClick={() => formatRange({ align: activeFormat?.align === align ? undefined : align })}
          >
            {{ left: "⇤", center: "↔", right: "⇥" }[align]}
          </ToolButton>
        ))}
        <ToolButton label="서식 지우기" disabled={!editor.mayWrite} onClick={() => formatRange(null)}>
          ⌫
        </ToolButton>
        <span className="sheet-toolbar__sep" aria-hidden="true" />
        {free ? null : (
          <button type="button" className="sheet-toolbar__text" onClick={() => onRules(activeColumn?.id ?? null)}>
            조건부 서식
          </button>
        )}
        <FreezeMenu freeze={{ cols: frozenCols, rows: frozenRows }} activeC={cur.c} activeR={cur.r} grouped={!!groupBy} onFreeze={onFreeze} />
        {editor.mayWrite ? (
          <>
            <button type="button" className="sheet-toolbar__text" onClick={() => editor.addColumn(columns[columns.length - 1]?.id ?? null)}>
              + 열
            </button>
            <button type="button" className="sheet-toolbar__text" onClick={() => editor.addRows(1)}>
              + 행
            </button>
          </>
        ) : null}
        <span className="sheet-toolbar__status" aria-live="polite">
          {editor.saving ? "저장 중…" : ""}
        </span>
        {toolbarEnd}
      </div>

      <div className="sheet-bar">
        <input
          className="sheet-bar__name"
          aria-label="칸 주소"
          key={`${cur.r}:${cur.c}:${multi}`}
          defaultValue={
            activeColumn && activeRef
              ? multi
                ? `${address(range.left, rowNumber(range.top))}:${address(range.right, rowNumber(range.bottom))}`
                : address(cur.c, rowNumber(cur.r))
              : ""
          }
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            const target = parseAddress(event.currentTarget.value);
            if (!target) return;
            const r = flat.findIndex((ref) => ref.number - 1 === target.row);
            if (r < 0 || target.col > lastCol) {
              say("그 칸은 지금 보이지 않아요. 필터나 숨긴 열을 확인해 주세요.");
              return;
            }
            move({ r, c: target.col }, false);
          }}
        />
        <span className="sheet-bar__fx" aria-hidden="true">
          fx
        </span>
        <span className="sheet-bar__field">
          {/* A textarea, so line breaks in a cell survive an edit here (Alt+Enter adds one). */}
          <textarea
            ref={barInput}
            className={barColors ? "sheet-bar__input has-colors" : "sheet-bar__input"}
            aria-label="수식 입력줄"
            rows={1}
            value={barText}
            readOnly={!!barLocked}
            title={barLocked ?? undefined}
            data-point-end={(editing?.bar ? editing.point : remote?.point)?.end}
            onFocus={() => {
              if (!barLocked && !editing && !remote) setEditing({ r: cur.r, c: cur.c, text: rawOf(cur.r, cur.c), bar: true, start: rawOf(cur.r, cur.c) });
            }}
            onChange={(event) => {
              const text = event.target.value;
              if (remote && pointing) pointing.setDraft({ ...remote, text, point: null, caret: event.target.selectionStart ?? text.length });
              else setEditing((before) => (before ? { ...before, text, point: null } : before));
            }}
            onKeyDown={(event) => {
              if (remote && pointing) {
                // A formula from another tab is saved, or dropped, back on its own tab.
                if ((event.key === "Enter" && !event.altKey) || event.key === "Tab" || event.key === "Escape") {
                  event.preventDefault();
                  pointing.endDraft(event.key === "Escape" ? "cancel" : "commit");
                }
                return;
              }
              if (!editing) return;
              if (event.key === "Enter" && event.altKey) {
                event.preventDefault();
                const text = breakAtCaret(event.currentTarget);
                setEditing((before) => (before ? { ...before, text, point: null } : before));
              } else if (event.key === "Enter") {
                event.preventDefault();
                commitEdit({ r: cur.r + 1, c: cur.c });
              } else if (event.key === "Escape") {
                event.preventDefault();
                cancelEdit();
              } else if (event.key === "Tab") {
                event.preventDefault();
                commitEdit({ r: cur.r, c: cur.c + 1 });
              }
            }}
            onBlur={() => editing?.bar && commitEdit()}
          />
          {barColors ? <FormulaColors text={barText} marks={barColors.marks} colors={barColors.colors} className="sheet-colors sheet-colors--bar" /> : null}
        </span>
      </div>

      <div
        ref={sheet}
        className={`roster__sheet roster__sheet--${density} sheet-scroll`}
        // A cell moved to by keys scrolls clear of the frozen header, rows and columns.
        style={{ scrollPaddingTop: headH + frozenRows * rowH, scrollPaddingLeft: frozenRight }}
      >
        <table
          className={`roster__table roster__table--${density} sheet-table`}
          role="grid"
          aria-label={label}
          aria-rowcount={flat.length + 2}
          aria-colcount={columns.length + 1}
          aria-multiselectable="true"
          style={{ width: total }}
        >
          <colgroup>
            <col style={{ width: GUTTER }} />
            {columns.map((column) => (
              <col key={column.id} style={{ width: width(column) }} />
            ))}
          </colgroup>
          <thead ref={head}>
            <tr aria-rowindex={1}>
              <td
                className="sheet-corner"
                aria-label="전체 선택"
                onMouseDown={() => {
                  setAnchor({ r: 0, c: 0 });
                  setActive({ r: lastRow, c: lastCol });
                }}
              />
              {columns.map((column, c) => (
                <HeaderCell
                  key={column.id}
                  column={column}
                  index={c}
                  letter={columnLetter(c)}
                  free={free}
                  sorts={sorts}
                  filtered={filtered.has(column.id)}
                  width={width(column)}
                  frozen={c < frozenCols}
                  left={lefts[c]}
                  selected={c >= range.left && c <= range.right && range.top === 0 && range.bottom === lastRow}
                  dragging={dragColumn === column.id}
                  onSort={(add) => onSort(column.id, add)}
                  onPoint={(extend) => (editing || remote ? pointTo(pointStart({ r: null, c }, extend), { r: null, c }) : false)}
                  onSelect={(extend) => {
                    if (extend) setAnchor((before) => before ?? { r: 0, c: cur.c });
                    else setAnchor({ r: 0, c });
                    setActive({ r: lastRow, c });
                  }}
                  onMenu={(event) => {
                    event.preventDefault();
                    setMenu({ kind: "column", c, r: cur.r, x: event.clientX, y: event.clientY });
                  }}
                  onResizeStart={(event) => startResize(column, event)}
                  onResizeFit={() => fitColumns(column)}
                  onResizeKey={(delta) => onResize(column.id, clampWidth(width(column) + delta))}
                  onDragStart={() => setDragColumn(column.id)}
                  onDragEnd={() => setDragColumn(null)}
                  onDrop={() => {
                    if (dragColumn && dragColumn !== column.id && column.id !== "person") onMove(dragColumn, column.id);
                    setDragColumn(null);
                  }}
                />
              ))}
            </tr>
          </thead>
          <tbody ref={body}>
            {frozenLines.map((line, at) => renderRow(line, at))}
            {padTop > 0 ? (
              <tr aria-hidden="true" className="roster__pad" style={{ height: padTop }}>
                <td colSpan={columns.length + 1} />
              </tr>
            ) : null}
            {lines.slice(from, to).map((line) =>
              line.kind === "group" ? (
                <tr key={`g:${line.key}`} className="roster__group-row">
                  <th scope="rowgroup" colSpan={columns.length + 1}>
                    <button
                      type="button"
                      aria-expanded={line.open}
                      onClick={() =>
                        setCollapsed((before) => {
                          const next = new Set(before);
                          if (next.has(line.key)) next.delete(line.key);
                          else next.add(line.key);
                          return next;
                        })
                      }
                    >
                      <span aria-hidden="true">{line.open ? "▾" : "▸"}</span> {groupBy?.label}: {line.label}
                      <span className="roster__group-count">{line.count}명</span>
                    </button>
                  </th>
                </tr>
              ) : (
                renderRow(line, null)
              ),
            )}
            {padBottom > 0 ? (
              <tr aria-hidden="true" className="roster__pad" style={{ height: padBottom }}>
                <td colSpan={columns.length + 1} />
              </tr>
            ) : null}
          </tbody>
          {free ? null : (
          <tfoot>
            <tr className="roster__totals" aria-rowindex={flat.length + 2}>
              <td className="sheet-gutter roster__sticky" />
              {columns.map((column, c) => (
                <td
                  key={column.id}
                  className={c < frozenCols ? "roster__sticky" : undefined}
                  style={frozenStyle(c)}
                  title={summarize(summaryRows, column)}
                >
                  {summarize(summaryRows, column)}
                </td>
              ))}
            </tr>
          </tfoot>
          )}
        </table>
        {!free && rows.length === 0 && operatorRows.length === 0 ? <p className="roster__empty">조건에 맞는 신청자가 없어요.</p> : null}
      </div>

      {menu ? (
        <SheetMenu
          menu={menu}
          column={columns[menu.c]}
          rowRef={flat[menu.r]}
          editor={editor}
          free={free}
          letter={columnLetter(menu.c)}
          selectedOperatorRows={flat
            .slice(range.top, range.bottom + 1)
            .filter((ref): ref is Extract<SheetRowRef, { kind: "operator" }> => ref.kind === "operator")
            .map((ref) => ref.id)}
          onClose={() => setMenu(null)}
          sorted={sorts.some((sort) => sort.id === columns[menu.c]?.id)}
          filtered={filtered.has(columns[menu.c]?.id ?? "")}
          hiddenColumns={hiddenColumns}
          onSort={(dir) => onSort(columns[menu.c].id, false, dir)}
          onHide={() => onHide(columns[menu.c].id)}
          onShow={(id) => onShow(id, columns[menu.c].id)}
          onFilter={(clear) => onFilter(columns[menu.c].id, clear)}
          onOpen={() => {
            const ref = flat[menu.r];
            if (ref?.kind === "participant") onOpen(ref.row);
          }}
          onEditRow={
            onEdit
              ? () => {
                  const ref = flat[menu.r];
                  if (ref?.kind === "participant") onEdit(ref.row);
                }
              : undefined
          }
          onCopy={() => void copy()}
          onCut={() => void copy(true)}
          onClear={clearValues}
          operatorIndex={(id) =>
            // A free tab's rows can be filtered or sorted: a new row goes by the row's place in the tab itself.
            free ? (book.layout.rowAt.get(operatorKey(id)) ?? -1) : operatorRows.findIndex((ref) => ref.kind === "operator" && ref.id === id)
          }
        />
      ) : null}

      <p className="roster__hint roster__live" aria-live="polite">
        {sentenceLines(shownNotice)}
      </p>
    </div>
  );
}

/**
 * The formula being typed with each reference in its colour (#946), laid over the editor whose own
 * text is see-through, and scrolled with it.
 */
function FormulaColors({ text, marks, colors, className }: { text: string; marks: RefMark[]; colors: number[]; className: string }) {
  const mirror = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = mirror.current;
    const input = el?.previousElementSibling;
    if (!el || !(input instanceof HTMLElement)) return;
    const sync = () => {
      el.scrollLeft = input.scrollLeft;
      el.scrollTop = input.scrollTop;
    };
    sync();
    const events = ["scroll", "input", "keyup", "keydown", "select", "mouseup", "focus"];
    events.forEach((name) => input.addEventListener(name, sync));
    return () => events.forEach((name) => input.removeEventListener(name, sync));
  }, []);
  useLayoutEffect(() => {
    const el = mirror.current;
    const input = el?.previousElementSibling;
    if (el && input instanceof HTMLElement) el.scrollLeft = input.scrollLeft;
  });
  const parts: ReactNode[] = [];
  let at = 0;
  marks.forEach((mark, i) => {
    if (mark.start > at) parts.push(text.slice(at, mark.start));
    parts.push(
      <span key={i} style={{ color: REF_COLORS[colors[i]] }}>
        {text.slice(mark.start, mark.end)}
      </span>,
    );
    at = mark.end;
  });
  if (at < text.length) parts.push(text.slice(at));
  return (
    <span ref={mirror} className={className} aria-hidden="true">
      {parts}
      {"\u200b"}
    </span>
  );
}

/** The click that ends a press used for pointing does not also press what is under it. */
function swallowNextClick() {
  const swallow = (click: MouseEvent) => {
    click.preventDefault();
    click.stopPropagation();
  };
  window.addEventListener(
    "mouseup",
    () => {
      window.addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 0);
    },
    { once: true },
  );
}

/** The text a cell shows, for measuring it when a column or row is fit to its content. */
function shownText(book: Workbook, ref: SheetRowRef, column: ColumnDef): string {
  if (ref.kind === "operator" || isOperatorColumn(column.id)) return book.display(ref.key, column.id);
  return ref.kind === "participant" ? column.text(ref.row) : "";
}

function range_(a: number, b: number): number[] {
  const out: number[] = [];
  for (let i = a; i <= b; i++) out.push(i);
  return out;
}

function ToolButton({
  label,
  pressed,
  disabled,
  onClick,
  children,
}: {
  label: string;
  pressed?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className="sheet-toolbar__button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      disabled={disabled}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function Palette({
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

function FreezeMenu({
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

function SheetMenu({
  menu,
  column,
  rowRef,
  editor,
  free,
  letter,
  selectedOperatorRows,
  sorted,
  filtered,
  hiddenColumns,
  onClose,
  onSort,
  onHide,
  onShow,
  onFilter,
  onOpen,
  onEditRow,
  onCopy,
  onCut,
  onClear,
  operatorIndex,
}: {
  menu: NonNullable<Menu>;
  column: ColumnDef | undefined;
  rowRef: SheetRowRef | undefined;
  editor: SheetEditor;
  free: boolean;
  letter: string;
  selectedOperatorRows: string[];
  sorted: boolean;
  filtered: boolean;
  hiddenColumns: ColumnDef[];
  onClose: () => void;
  onSort: (dir: "asc" | "desc" | null) => void;
  onHide: () => void;
  onShow: (id: string) => void;
  onFilter: (clear?: boolean) => void;
  onOpen: () => void;
  onEditRow?: () => void;
  onCopy: () => void;
  onCut: () => void;
  onClear: () => void;
  operatorIndex: (id: string) => number;
}) {
  const [renaming, setRenaming] = useState(false);
  const [showing, setShowing] = useState(false);
  const [label, setLabel] = useState(column?.label ?? "");
  if (!column) return null;
  const operator = isOperatorColumn(column.id);
  const act = (fn: () => void) => () => {
    fn();
    onClose();
  };
  const item = (text: string, fn: () => void, disabled = false) => (
    <button type="button" role="menuitem" disabled={disabled} onClick={act(fn)}>
      {text}
    </button>
  );
  const style = { left: Math.min(menu.x, window.innerWidth - 240), top: Math.min(menu.y, window.innerHeight - 360) };
  const may = editor.mayWrite;
  return (
    <div className="sheet-menu" role="menu" aria-label="칸 메뉴" style={style} onKeyDown={(event) => event.key === "Escape" && onClose()}>
      {menu.kind === "column" && free ? (
        <>
          {item("왼쪽에 열 삽입", () => editor.addColumn(leftOf(column.id)), !may)}
          {item("오른쪽에 열 삽입", () => editor.addColumn(column.id), !may)}
          <hr />
          {item("오름차순 정렬 (가→하)", () => onSort("asc"))}
          {item("내림차순 정렬 (하→가)", () => onSort("desc"))}
          {sorted ? item("정렬 해제", () => onSort(null)) : null}
          {item("필터", () => onFilter())}
          {filtered ? item("필터 해제", () => onFilter(true)) : null}
          <hr />
          {item(`${letter}열 삭제`, () => {
            if (window.confirm(`${letter}열과 그 안의 값을 지울까요? Ctrl+Z로 되돌릴 수 있어요.`)) editor.deleteColumn(column.id);
          }, !may)}
        </>
      ) : menu.kind === "column" ? (
        <>
          {renaming ? (
            <form
              className="sheet-menu__rename"
              onSubmit={(event) => {
                event.preventDefault();
                editor.renameColumn(column.id, label);
                onClose();
              }}
            >
              <input aria-label="열 이름" autoFocus value={label} maxLength={100} onChange={(event) => setLabel(event.target.value)} />
              <button type="submit">저장</button>
            </form>
          ) : null}
          {operator && may ? (
            <button type="button" role="menuitem" onClick={() => setRenaming(true)}>
              열 이름 바꾸기
            </button>
          ) : null}
          {may && column.id !== "person" ? item("왼쪽에 열 삽입", () => editor.addColumn(leftOf(column.id))) : null}
          {may ? item("오른쪽에 열 삽입", () => editor.addColumn(column.id)) : null}
          <hr />
          {item("오름차순 정렬 (가→하)", () => onSort("asc"))}
          {item("내림차순 정렬 (하→가)", () => onSort("desc"))}
          {sorted ? item("정렬 해제", () => onSort(null)) : null}
          {item("필터", () => onFilter())}
          {filtered ? item("필터 해제", () => onFilter(true)) : null}
          <hr />
          {column.id !== "person" ? item("열 숨기기", onHide) : null}
          {hiddenColumns.length > 0 ? (
            <button type="button" role="menuitem" aria-expanded={showing} onClick={() => setShowing(!showing)}>
              숨긴 열 보이기 ({hiddenColumns.length})
            </button>
          ) : null}
          {showing ? (
            <span className="sheet-menu sheet-menu--inline" role="group" aria-label="숨긴 열">
              {hiddenColumns.map((hidden) => (
                <button key={hidden.id} type="button" role="menuitem" onClick={act(() => onShow(hidden.id))}>
                  {hidden.label}
                </button>
              ))}
            </span>
          ) : null}
          {operator && may
            ? item("열 삭제", () => {
                if (window.confirm(`"${column.label}" 열과 그 안의 값을 지울까요? Ctrl+Z로 되돌릴 수 있어요.`)) editor.deleteColumn(column.id);
              })
            : null}
        </>
      ) : (
        <>
          {item("잘라내기 (Ctrl+X)", onCut, !may)}
          {item("복사 (Ctrl+C)", onCopy)}
          <span className="sheet-menu__note">붙여넣기는 Ctrl(⌘)+V</span>
          {item("값 지우기", onClear, !may)}
          <hr />
          {rowRef?.kind === "participant" ? (
            <>
              {item("신청 상세 보기", onOpen)}
              {onEditRow ? item("운영 정보 수정 (E)", onEditRow) : null}
            </>
          ) : rowRef?.kind === "operator" && may ? (
            <>
              {item("위에 행 삽입", () => editor.addRows(1, operatorIndex(rowRef.id)))}
              {item("아래에 행 삽입", () => editor.addRows(1, operatorIndex(rowRef.id) + 1))}
              {item(selectedOperatorRows.length > 1 ? `행 ${selectedOperatorRows.length}개 삭제` : "행 삭제", () =>
                editor.deleteRows(selectedOperatorRows.length > 0 ? selectedOperatorRows : [rowRef.id]),
              )}
            </>
          ) : null}
        </>
      )}
    </div>
  );

  function leftOf(id: string): string | null {
    // "Insert left" is "insert right of the column before"; the menu passes the shown order.
    const shown = [...document.querySelectorAll<HTMLElement>("th[data-col]")].map((th) => th.dataset.col!);
    const at = shown.indexOf(id);
    return at > 0 ? shown[at - 1] : null;
  }
}

const SheetLine = memo(function SheetLine({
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

function HeaderCell({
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
  left: number;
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

function DataCell({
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

/** A cell for the clipboard: with a tab or line break it is quoted, so Sheets and Excel keep it one cell. */
function clipboardCell(text: string): string {
  return /[\t\r\n]/.test(text) || text.startsWith('"') ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Puts a line break at the caret of a cell editor and returns the new text; the caret follows it. */
function breakAtCaret(field: HTMLTextAreaElement): string {
  const { value, selectionStart, selectionEnd } = field;
  const at = selectionStart + 1;
  requestAnimationFrame(() => field.setSelectionRange(at, at));
  return value.slice(0, selectionStart) + "\n" + value.slice(selectionEnd);
}

/**
 * The selected cell's one text field: hidden while the cell is only selected, the editor once text
 * arrives. Being the same element throughout, a Hangul syllable begun on a selected cell keeps
 * composing in it. Only the selected (or edited) cell renders it.
 */
function CellField({
  label,
  text,
  r,
  c,
  editing,
  colors,
  complete,
  onType,
  onCompositionStart,
  onCompositionEnd,
  onEditChange,
  onEditKey,
  onEditBlur,
}: {
  label: string;
  text: string;
  r: number;
  c: number;
  editing: Editing | null;
  /** The formula's references are colored over the editor (#946). */
  colors: boolean;
  /** Tab's function-name completion of the text, when one is offered. */
  complete: ((value: string) => string) | null;
  onType: (r: number, c: number, text: string) => void;
  onCompositionStart: () => void;
  onCompositionEnd: () => void;
  onEditChange: (text: string) => void;
  onEditKey: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  onEditBlur: () => void;
}) {
  const field = useRef<HTMLTextAreaElement>(null);
  const on = editing !== null;
  const opened = on && !editing.typed;
  useLayoutEffect(() => {
    // The editor has the focus (a composition is already in it, so this moves nothing then). Opened
    // with Enter, F2 or a double click, the caret goes after the text; a typed edit is left alone,
    // since moving the caret would break a syllable still being composed.
    const el = field.current;
    if (!on || !el) return;
    if (document.activeElement !== el) el.focus({ preventScroll: true });
    if (opened) el.setSelectionRange(el.value.length, el.value.length);
  }, [on, opened]);
  return (
    <textarea
      ref={field}
      className={editing ? (colors ? "sheet-editor has-colors" : "sheet-editor") : "sheet-catcher"}
      data-point-end={editing?.point?.end}
      aria-label={editing ? `${label} 고치기` : `${label} ${text}`.trim()}
      tabIndex={-1}
      rows={1}
      spellCheck={editing ? undefined : false}
      value={editing ? editing.text : ""}
      onChange={(event) => (editing ? onEditChange(event.target.value) : event.target.value && onType(r, c, event.target.value))}
      onCompositionStart={() => {
        onCompositionStart();
        if (!editing) onType(r, c, "");
      }}
      onCompositionEnd={onCompositionEnd}
      onKeyDown={
        editing
          ? (event) => {
              if (!composing(event) && event.key === "Tab" && complete) {
                event.preventDefault();
                onEditChange(complete(editing.text));
                return;
              }
              if (!composing(event) && event.key === "Enter" && event.altKey) {
                event.preventDefault();
                onEditChange(breakAtCaret(event.currentTarget));
                return;
              }
              onEditKey(event);
            }
          : undefined
      }
      onBlur={editing ? onEditBlur : undefined}
    />
  );
}

/** 조장 mark: a small star, spoken as "조장" (the group cell's text reads "2조 · 조장" for copy and search). */
export function LeaderMark() {
  return (
    <svg className="roster__leader" role="img" aria-label="조장" width="14" height="14" viewBox="0 0 20 20" focusable="false">
      <path
        d="M10 2.5l2.2 4.6 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5L2.8 7.8l5-.7L10 2.5z"
        fill="currentColor"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
    </svg>
  );
}
