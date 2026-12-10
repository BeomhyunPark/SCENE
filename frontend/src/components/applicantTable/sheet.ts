import type { TableRow } from "../../api/applications";
import {
  cellKey,
  OPERATOR_COLUMN,
  OPERATOR_ROW,
  PARTICIPANT_ROW,
  type CellFormat,
  type SheetBody,
  type SheetRule,
} from "../../api/rosterSheet";
import { columnIndex, columnLetter, evaluate, evaluateAll, formatNumber, isError, parseNumber, quoteSheet, rewriteRefs, spills, toText, type Resolver, type Scalar, type Value } from "./formula";
import type { ColumnDef } from "./model";

/**
 * The 참가 현황 sheet (#509): participant rows and operator rows, table columns and operator
 * columns, and the values formulas see. Formulas are typed in A1 notation but stored with column ids
 * and row keys (`[[colId@rowKey]]`, `[[colId]]` for a whole column), so a new applicant, a moved
 * column or another operator's view never changes what a formula points at.
 *
 * - Column letters follow the reader's column order: the shown columns, then the hidden ones.
 * - Row numbers are fixed: participants in submission order, then the operator rows. Sorting and
 *   filtering only change which rows are drawn where, as in a Sheets filter view.
 * - A reference to another tab (#855) is stored with the tab's id: `[[tabId!colId@rowKey]]`, so a
 *   renamed tab keeps its formulas and a deleted one reads #REF!. The participant sheet's id is
 *   ROSTER_TAB.
 * - A spilling formula (=UNIQUE(…), #869) lays its list out from its own cell down (and right): the
 *   empty cells it covers show the list, other formulas read them, and a cell in the way that holds
 *   something makes it #SPILL!, as in Sheets.
 */

/** The participant sheet's id in stored references to it from other tabs. */
export const ROSTER_TAB = "roster";

export type SheetRowRef =
  | { kind: "participant"; key: string; row: TableRow; number: number }
  | { kind: "operator"; key: string; id: string; number: number };

export const participantKey = (row: TableRow) => PARTICIPANT_ROW + (row.participantId || row.applicationId);
export const operatorKey = (id: string) => OPERATOR_ROW + id;
export const isOperatorColumn = (id: string) => id.startsWith(OPERATOR_COLUMN);

export type Layout = {
  colIds: string[];
  rowKeys: string[];
  colAt: Map<string, number>;
  rowAt: Map<string, number>;
  /** This sheet's tab id and the other tabs, set when the tabs are linked. */
  tab?: string;
  tabs?: Tabs;
};

/** The tabs of one workbook, found by the name a formula writes or by the id it stores. */
export type TabLink = { id: string; name: string; book: Workbook };
export type Tabs = { byName: (name: string) => TabLink | null; byId: (id: string) => TabLink | null };

export function layoutOf(colIds: string[], rowKeys: string[]): Layout {
  return {
    colIds,
    rowKeys,
    colAt: new Map(colIds.map((id, index) => [id, index])),
    rowAt: new Map(rowKeys.map((key, index) => [key, index])),
  };
}

/** Joins the participant sheet and the free tabs so formulas can name each other (#855). */
export function linkTabs(links: readonly TabLink[]): Tabs {
  const byId = new Map(links.map((link) => [link.id, link]));
  const byName = new Map(links.map((link) => [link.name.toLowerCase(), link]));
  const tabs: Tabs = {
    byName: (name) => byName.get(name.trim().toLowerCase()) ?? null,
    byId: (id) => byId.get(id) ?? null,
  };
  for (const link of links) {
    link.book.layout.tab = link.id;
    link.book.layout.tabs = tabs;
  }
  return tabs;
}

const STORED = /\[\[(?:([A-Za-z0-9_-]+)!)?(\$?)([^@\]!]+?)(?:@(\$?)([^\]]+))?\]\]/g;
// "P!A1:P!B9" → "P!A1:B9": the end of a range on the same tab does not repeat its name.
const REPEATED_TAB = /((?:'(?:[^']|'')+'|[A-Za-z_가-힣][A-Za-z0-9_.가-힣]*)!)(\$?[A-Z]+\$?[0-9]*):\1/g;

// A range whose both ends are gone is one #REF!, so the formula still reads as a #REF! value.
const BROKEN_RANGE = /#REF!:#REF!/g;

/** "=SUM(B2:B9)" as the reader typed it → stored with ids. Text that is not a formula is kept. */
export function toStored(raw: string, layout: Layout): string {
  if (!raw.startsWith("=")) return raw;
  return (
    "=" +
    rewriteRefs(raw.slice(1), ({ col, row, absCol, absRow, sheet }) => {
      let target = layout;
      let tab = "";
      if (sheet !== null) {
        const link = layout.tabs?.byName(sheet);
        if (!link) return null;
        target = link.book.layout;
        tab = `${link.id}!`;
      }
      const colId = target.colIds[col];
      if (colId === undefined) return null;
      if (row === null) return `[[${tab}${absCol ? "$" : ""}${colId}]]`;
      const rowKey = target.rowKeys[row];
      if (rowKey === undefined) return null;
      return `[[${tab}${absCol ? "$" : ""}${colId}@${absRow ? "$" : ""}${rowKey}]]`;
    }).replace(BROKEN_RANGE, "#REF!")
  );
}

/** Stored formula → A1 text in the reader's layout. A column, row or tab that is gone reads #REF!. */
export function toA1(stored: string, layout: Layout): string {
  if (!stored.startsWith("=") || !stored.includes("[[")) return stored;
  const out = stored.replace(
    STORED,
    (_all, tab: string | undefined, absCol: string, colId: string, absRow: string | undefined, rowKey: string | undefined) => {
      let target = layout;
      let prefix = "";
      if (tab !== undefined) {
        const link = layout.tabs?.byId(tab);
        if (!link) return "#REF!";
        target = link.book.layout;
        prefix = `${quoteSheet(link.name)}!`;
      }
      const col = target.colAt.get(colId);
      if (col === undefined) return "#REF!";
      const letter = `${prefix}${absCol}${columnLetter(col)}`;
      if (rowKey === undefined) return letter;
      const row = target.rowAt.get(rowKey);
      if (row === undefined) return "#REF!";
      return `${letter}${absRow ?? ""}${row + 1}`;
    },
  );
  return out.includes("!") ? out.replace(BROKEN_RANGE, "#REF!").replace(REPEATED_TAB, "$1$2:") : out;
}

/** A typed value: numbers become numbers, the rest stays text. */
export function literal(text: string): Scalar {
  if (text === "") return null;
  const upper = text.trim().toUpperCase();
  if (upper === "TRUE") return true;
  if (upper === "FALSE") return false;
  if (/^-?[0-9][0-9,]*(\.[0-9]+)?$|^-?\.[0-9]+$/.test(text.trim())) return parseNumber(text);
  return text;
}

export class Workbook {
  readonly layout: Layout;
  private readonly byId: Map<string, ColumnDef>;
  private readonly rowByKey: Map<string, TableRow>;
  private readonly cache = new Map<string, Scalar>();
  private readonly busy = new Set<string>();
  /** Spilled lists by their formula's cell key (#869). */
  private readonly blocks = new Map<string, Scalar[][]>();
  private anchorList: { col: number; row: number }[] | null = null;

  constructor(
    /** The participant sheet's document, or a free tab's. */
    readonly doc: SheetBody,
    columns: readonly ColumnDef[],
    /** Column ids in letter order. */
    colOrder: readonly string[],
    readonly rows: readonly SheetRowRef[],
  ) {
    this.byId = new Map(columns.map((column) => [column.id, column]));
    this.rowByKey = new Map(rows.flatMap((row) => (row.kind === "participant" ? [[row.key, row.row] as const] : [])));
    this.layout = layoutOf([...colOrder], rows.map((row) => row.key));
  }

  /** The stored text of a cell the sheet holds (operator columns, operator rows). */
  stored(rowKey: string, colId: string): string {
    return this.doc.cells[cellKey(rowKey, colId)]?.v ?? "";
  }

  /** What the editor and the formula bar show: a formula in A1, or the plain text. */
  raw(rowKey: string, colId: string): string {
    const holds = rowKey.startsWith(OPERATOR_ROW) || isOperatorColumn(colId);
    if (holds) return toA1(this.stored(rowKey, colId), this.layout);
    const row = this.rowByKey.get(rowKey);
    const column = this.byId.get(colId);
    return row && column ? column.text(row) : "";
  }

  value(rowKey: string, colId: string, inRange = false): Scalar {
    const key = cellKey(rowKey, colId);
    const cached = this.cache.get(key);
    if (cached !== undefined) return cached;
    // A range that holds the formula's own cell skips it, as a total under its column needs.
    if (this.busy.has(key)) return inRange ? null : { error: "#CIRC!" };
    this.busy.add(key);
    let out: Scalar;
    try {
      out = this.compute(rowKey, colId);
    } finally {
      this.busy.delete(key);
    }
    this.cache.set(key, out);
    return out;
  }

  /** The same sheet over another document and rows (#869): a chat proposal's preview before "적용". */
  withDoc(doc: SheetBody, colOrder: readonly string[], rows: readonly SheetRowRef[]): Workbook {
    const next = new Workbook(doc, [...this.byId.values()], colOrder, rows);
    next.layout.tab = this.layout.tab;
    next.layout.tabs = this.layout.tabs;
    return next;
  }

  private holds(rowKey: string, colId: string): boolean {
    return rowKey.startsWith(OPERATOR_ROW) || isOperatorColumn(colId);
  }

  private compute(rowKey: string, colId: string): Scalar {
    if (this.holds(rowKey, colId)) {
      const stored = this.stored(rowKey, colId);
      if (stored === "") return this.spilledAt(rowKey, colId) ?? null;
      if (!stored.startsWith("=")) return literal(stored);
      const source = toA1(stored, this.layout).slice(1);
      if (!spills(source)) return evaluate(source, this.resolver());
      return this.spill(rowKey, colId, evaluateAll(source, this.resolver()));
    }
    const row = this.rowByKey.get(rowKey);
    const column = this.byId.get(colId);
    if (!row || !column) return null;
    const n = column.number?.(row);
    if (n !== undefined && n !== null) return n;
    const text = column.text(row);
    if (column.type === "status" || column.type === "group" || column.type === "room" || column.type === "ride") return text || null;
    return literal(text);
  }

  /** The cells whose formula spills (#869), found once per document. */
  private anchors(): { col: number; row: number }[] {
    if (this.anchorList) return this.anchorList;
    const out: { col: number; row: number }[] = [];
    for (const [key, cell] of Object.entries(this.doc.cells)) {
      if (!cell.v?.startsWith("=") || !/UNIQUE/i.test(cell.v)) continue;
      const [rowKey, colId] = key.split("|");
      const row = this.layout.rowAt.get(rowKey);
      const col = this.layout.colAt.get(colId);
      if (row === undefined || col === undefined || !this.holds(rowKey, colId)) continue;
      if (spills(toA1(cell.v, this.layout).slice(1))) out.push({ col, row });
    }
    this.anchorList = out;
    return out;
  }

  /** A spilling formula's first value; the rest go to the empty cells below and right of it. */
  private spill(rowKey: string, colId: string, value: Value): Scalar {
    if (!Array.isArray(value)) return value;
    const height = value.length;
    const width = value[0]?.length ?? 0;
    if (height * width <= 1) return value[0]?.[0] ?? null;
    const row = this.layout.rowAt.get(rowKey)!;
    const col = this.layout.colAt.get(colId)!;
    if (row + height > this.layout.rowKeys.length || col + width > this.layout.colIds.length) return { error: "#SPILL!" };
    for (let r = 0; r < height; r++) {
      for (let c = 0; c < width; c++) {
        if (r === 0 && c === 0) continue;
        const key = this.layout.rowKeys[row + r];
        const id = this.layout.colIds[col + c];
        if (!this.holds(key, id) || this.stored(key, id) !== "") return { error: "#SPILL!" };
      }
    }
    this.blocks.set(cellKey(rowKey, colId), value);
    return value[0][0] ?? null;
  }

  /** The value a spilled list puts in this empty cell, or undefined. */
  private spilledAt(rowKey: string, colId: string): Scalar | undefined {
    const anchors = this.anchors();
    if (anchors.length === 0) return undefined;
    const row = this.layout.rowAt.get(rowKey);
    const col = this.layout.colAt.get(colId);
    if (row === undefined || col === undefined) return undefined;
    for (const anchor of anchors) {
      if (anchor.row > row || anchor.col > col || (anchor.row === row && anchor.col === col)) continue;
      const key = this.layout.rowKeys[anchor.row];
      const id = this.layout.colIds[anchor.col];
      // A list still being worked out reads this cell: it is blank to it, not circular.
      if (this.busy.has(cellKey(key, id))) continue;
      this.value(key, id);
      const block = this.blocks.get(cellKey(key, id));
      if (!block) continue;
      const line = block[row - anchor.row];
      if (line && col - anchor.col < line.length) return line[col - anchor.col] ?? null;
    }
    return undefined;
  }

  /** How formulas read this sheet, from this tab or from another. */
  resolver(): Resolver {
    return {
      rowCount: this.layout.rowKeys.length,
      colCount: this.layout.colIds.length,
      cell: (c, r, inRange) => this.value(this.layout.rowKeys[r], this.layout.colIds[c], inRange),
      sheet: (name) => this.layout.tabs?.byName(name)?.book.resolver() ?? null,
    };
  }

  display(rowKey: string, colId: string): string {
    const value = this.value(rowKey, colId);
    if (typeof value === "number") return formatNumber(value);
    return toText(value);
  }

  isFormula(rowKey: string, colId: string): boolean {
    return this.stored(rowKey, colId).startsWith("=");
  }

  /** The cell's own format with every matching conditional rule laid over it. */
  format(rowKey: string, colId: string): CellFormat | undefined {
    const own = this.doc.cells[cellKey(rowKey, colId)]?.f;
    const rules = this.doc.rules.filter((rule) => rule.col === colId);
    if (rules.length === 0) return own;
    let out: CellFormat | undefined = own;
    for (const rule of rules) {
      if (!ruleMatches(rule, this.value(rowKey, colId))) continue;
      out = { ...out, ...(rule.fill ? { fill: rule.fill } : {}), ...(rule.color ? { color: rule.color } : {}), ...(rule.b ? { b: true } : {}) };
    }
    return out;
  }
}

export function ruleMatches(rule: SheetRule, value: Scalar): boolean {
  const text = toText(value).trim();
  const target = rule.value.trim();
  switch (rule.op) {
    case "empty":
      return text === "";
    case "notEmpty":
      return text !== "";
    case "eq":
      return text.toLowerCase() === target.toLowerCase();
    case "neq":
      return text.toLowerCase() !== target.toLowerCase();
    case "contains":
      return target !== "" && text.toLowerCase().includes(target.toLowerCase());
    case "notContains":
      return target === "" || !text.toLowerCase().includes(target.toLowerCase());
    default: {
      const a = typeof value === "number" ? value : parseNumber(text);
      const b = parseNumber(target);
      if (a === null || b === null || isError(value)) return false;
      return { gt: a > b, gte: a >= b, lt: a < b, lte: a <= b }[rule.op];
    }
  }
}

export const RULE_LABELS: Record<SheetRule["op"], string> = {
  empty: "비어 있음",
  notEmpty: "비어 있지 않음",
  eq: "값이 같음",
  neq: "값이 다름",
  contains: "포함",
  notContains: "포함하지 않음",
  gt: "보다 큼",
  gte: "이상",
  lt: "보다 작음",
  lte: "이하",
};

/** The operator columns as table columns, so filters, sorting, counting and copy treat them alike. */
export function operatorColumns(doc: SheetBody, book: () => Workbook): ColumnDef[] {
  return doc.columns.map((column) => {
    const id = OPERATOR_COLUMN + column.id;
    const value = (row: TableRow) => book().value(participantKey(row), id);
    const text = (row: TableRow) => book().display(participantKey(row), id);
    return {
      id,
      label: column.label,
      type: "sheet" as const,
      defaultVisible: true,
      countable: true,
      text,
      buckets: (row: TableRow) => {
        const shown = text(row).trim();
        return shown ? [shown] : [];
      },
      sortValue: (row: TableRow) => {
        const v = value(row);
        if (typeof v === "number") return v;
        const shown = toText(v).trim();
        return shown || null;
      },
      number: (row: TableRow) => {
        const v = value(row);
        return typeof v === "number" ? v : null;
      },
    };
  });
}

/**
 * Where the operator columns go among the shown columns. A column the reader already placed (moved
 * by dragging) stays where it is; any other goes right after the column it was added next to
 * (`after`), or at the end when that column is not shown. `hidden` columns stay out.
 */
export function placeOperatorColumns(shown: readonly string[], doc: SheetBody, hidden: readonly string[] = []): string[] {
  const known = new Set(doc.columns.map((column) => OPERATOR_COLUMN + column.id));
  const out = shown.filter((id) => !isOperatorColumn(id) || (known.has(id) && !hidden.includes(id)));
  const pending = doc.columns
    .map((column) => ({ id: OPERATOR_COLUMN + column.id, after: column.after }))
    .filter((item) => !out.includes(item.id) && !hidden.includes(item.id));
  let guard = pending.length + 1;
  while (pending.length > 0 && guard-- > 0) {
    for (let i = 0; i < pending.length; i++) {
      const item = pending[i];
      const at = item.after ? out.indexOf(item.after) : -1;
      // Wait for a pending column this one was added next to.
      if (item.after && at < 0 && pending.some((other) => other.id === item.after)) continue;
      if (at >= 0) {
        // After the anchor and after earlier columns added next to the same anchor.
        let place = at + 1;
        while (place < out.length && isOperatorColumn(out[place]) && doc.columns.find((column) => OPERATOR_COLUMN + column.id === out[place])?.after === item.after) place++;
        out.splice(place, 0, item.id);
      } else out.push(item.id);
      pending.splice(i, 1);
      i--;
    }
  }
  return out;
}

/** Parses "B12" for the name box. */
export function parseAddress(text: string): { col: number; row: number } | null {
  const match = /^\s*\$?([A-Za-z]{1,3})\$?([0-9]+)\s*$/.exec(text);
  if (!match) return null;
  return { col: columnIndex(match[1]), row: Number(match[2]) - 1 };
}

/** Tab-separated text (Sheets and Excel clipboard) → rows of cells. Quoted cells may hold tabs and line breaks. */
export function parseClipboard(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const body = text.replace(/\r\n?/g, "\n").replace(/\n$/, "");
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (quoted) {
      if (ch === '"' && body[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
      continue;
    }
    if (ch === '"' && cell === "") quoted = true;
    else if (ch === "\t") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  row.push(cell);
  rows.push(row);
  return rows;
}

/** Next values for a fill: a run of numbers continues its step, anything else repeats. */
export function fillSeries(source: readonly string[], count: number): string[] {
  const numbers = source.map((text) => (text.startsWith("=") ? null : literal(text)));
  if (source.length >= 2 && numbers.every((n) => typeof n === "number")) {
    const list = numbers as number[];
    const step = list[list.length - 1] - list[list.length - 2];
    return Array.from({ length: count }, (_, i) => formatNumber(list[list.length - 1] + step * (i + 1)));
  }
  // "1일차, 2일차" or "10%, 20%": the same words around a whole number that steps.
  const parts = source.map((text) => /^(\D*?)(\d+)(\D*)$/.exec(text));
  if (source.length >= 2 && parts.every((m) => m && m[1] === parts[0]![1] && m[3] === parts[0]![3] && !m[1].startsWith("="))) {
    const [, before, , after] = parts[0]!;
    const last = Number(parts[parts.length - 1]![2]);
    const step = last - Number(parts[parts.length - 2]![2]);
    return Array.from({ length: count }, (_, i) => `${before}${last + step * (i + 1)}${after}`);
  }
  return Array.from({ length: count }, (_, i) => source[i % source.length]);
}

/** A free tab's workbook (#855): its own rows and columns, every cell typed into. */
export function tabWorkbook(tab: SheetBody): { book: Workbook; columns: ColumnDef[]; rows: SheetRowRef[] } {
  let book: Workbook | null = null;
  const columns = operatorColumns(tab, () => book!);
  const rows: SheetRowRef[] = tab.rows.map((row, index) => ({ kind: "operator", key: operatorKey(row.id), id: row.id, number: index + 1 }));
  book = new Workbook(tab, columns, columns.map((column) => column.id), rows);
  return { book, columns, rows };
}
