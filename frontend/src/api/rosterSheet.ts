import { apiRequest } from "./client";
import { ApiError } from "./errors";

/**
 * 참가 현황 operator sheet (#507, #508): operator-only columns, operator rows under the
 * participants, cell values (text or "=formula"), cell formats and conditional format rules. One
 * document per event, shared by the operators; participants never see it.
 *
 * Row keys: `p:<participantId>` for a participant (kept across revisions), `r:<id>` for an operator
 * row. Column keys: `c:<id>` for an operator column, the table's own column id otherwise. A
 * participant row takes a value only in an operator column; an operator row takes one anywhere.
 */
export type CellFormat = {
  b?: boolean;
  i?: boolean;
  s?: boolean;
  u?: boolean;
  color?: string;
  fill?: string;
  align?: "left" | "center" | "right";
};

export type SheetCell = { v?: string; f?: CellFormat };
export type SheetColumn = { id: string; label: string; after: string | null };
export type SheetRuleOp = "empty" | "notEmpty" | "eq" | "neq" | "contains" | "notContains" | "gt" | "gte" | "lt" | "lte";
export type SheetRule = { id: string; col: string; op: SheetRuleOp; value: string; color?: string; fill?: string; b?: boolean };

/** Columns, rows, cells and rules: the participant sheet, or one free tab. */
export type SheetBody = {
  columns: SheetColumn[];
  rows: { id: string }[];
  cells: Record<string, SheetCell>;
  rules: SheetRule[];
};

/**
 * A free tab (#855): a blank sheet of its own rows and columns, every cell typed into. Columns are
 * in letter order; a header label is optional.
 */
export type SheetTab = SheetBody & { id: string; name: string };

export type SheetDoc = SheetBody & { tabs: SheetTab[] };

export type RosterSheet = {
  doc: SheetDoc;
  version: number;
  updatedAt: string | null;
  updatedByDisplayName: string | null;
};

/** `tab`: the free tab the operation applies in; none for the participant sheet. */
type InTab = { tab?: string };

export type SheetOp =
  | ({ op: "addColumn"; id: string; label: string; after: string | null } & InTab)
  | ({ op: "updateColumn"; id: string; label: string } & InTab)
  | ({ op: "deleteColumn"; id: string } & InTab)
  | ({ op: "addRow"; id: string; index?: number | null } & InTab)
  | ({ op: "deleteRow"; id: string } & InTab)
  | ({ op: "setCell"; row: string; col: string; value?: string | null; format?: CellFormat | null } & InTab)
  | ({ op: "setRules"; rules: SheetRule[] } & InTab)
  /**
   * A blank tab of `columns` × `rows` (26 × 100 when left out). Its column and row ids are "1", "2",
   * …, so the same request can fill it: `r:1|c:1` is A1.
   */
  | { op: "addTab"; id: string; name: string; index?: number | null; columns?: number; rows?: number; tab?: never }
  | { op: "renameTab"; id: string; name: string; tab?: never }
  | { op: "moveTab"; id: string; index: number; tab?: never }
  | { op: "deleteTab"; id: string; tab?: never };

export const EMPTY_DOC: SheetDoc = { columns: [], rows: [], cells: {}, rules: [], tabs: [] };

/** The participant sheet's tab: always first, named in formulas as `참가자!C:C`. */
export const ROSTER_TAB_NAME = "참가자";
export const TAB_NAME_MAX = 50;
export const TABS_MAX = 20;
export const TAB_COLUMNS_DEFAULT = 26;
export const TAB_ROWS_DEFAULT = 100;

/** Why a tab name cannot be used, or null. Mirrors the server: unique, no ! ' [ ], not 참가자. */
export function tabNameProblem(name: string, tabs: readonly SheetTab[], self?: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return "탭 이름을 적어 주세요.";
  if ([...trimmed].length > TAB_NAME_MAX) return `탭 이름은 ${TAB_NAME_MAX}자까지 쓸 수 있어요.`;
  if (/[!'[\]\p{Cc}]/u.test(trimmed)) return "탭 이름에는 ! ' [ ] 를 쓸 수 없어요.";
  const lower = trimmed.toLowerCase();
  if (lower === ROSTER_TAB_NAME.toLowerCase() || tabs.some((tab) => tab.id !== self && tab.name.toLowerCase() === lower)) {
    return "같은 이름의 탭이 있어요.";
  }
  return null;
}
export const EMPTY_SHEET: RosterSheet = { doc: EMPTY_DOC, version: 0, updatedAt: null, updatedByDisplayName: null };

export const OPERATOR_COLUMN = "c:";
export const OPERATOR_ROW = "r:";
export const PARTICIPANT_ROW = "p:";

export const cellKey = (row: string, col: string) => `${row}|${col}`;

export function getRosterSheet(eventId: string, signal?: AbortSignal): Promise<RosterSheet> {
  return apiRequest<unknown>(`/api/v1/operator/events/${eventId}/roster-sheet`, { signal }).then(parseSheet);
}

/** Applies `ops` in order on the server (needs PARTICIPANT_WRITE). Different cells never conflict. */
export function applyRosterSheetOps(eventId: string, ops: SheetOp[]): Promise<RosterSheet> {
  return apiRequest<unknown>(`/api/v1/operator/events/${eventId}/roster-sheet/ops`, {
    method: "POST",
    body: { ops },
  }).then(parseSheet);
}

/** A short random id for a new column or row. */
export function newSheetId(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

/**
 * The server's operations, run locally so an edit shows at once (and by the mock server). Throws
 * on an operation the server would refuse, without changing `doc`.
 */
export function applyOps(doc: SheetDoc, ops: readonly SheetOp[]): SheetDoc {
  let tabs = [...doc.tabs];
  const main: SheetBody = { columns: [...doc.columns], rows: [...doc.rows], cells: { ...doc.cells }, rules: [...doc.rules] };
  const copied = new Set<string>();
  const sheetOf = (id: string | undefined): SheetBody => {
    if (id === undefined) return main;
    const at = tabs.findIndex((tab) => tab.id === id);
    if (at < 0) throw new Error("missing tab");
    if (!copied.has(id)) {
      const tab = tabs[at];
      tabs[at] = { ...tab, columns: [...tab.columns], rows: [...tab.rows], cells: { ...tab.cells }, rules: [...tab.rules] };
      copied.add(id);
    }
    return tabs[at];
  };
  for (const op of ops) {
    switch (op.op) {
      case "addTab": {
        if (tabs.some((tab) => tab.id === op.id)) throw new Error("duplicate tab");
        if (tabs.length >= TABS_MAX || tabNameProblem(op.name, tabs)) throw new Error("tab name");
        const count = (n: number | undefined, fallback: number) => Array.from({ length: n ?? fallback }, (_, i) => String(i + 1));
        const tab: SheetTab = {
          id: op.id,
          name: op.name.trim(),
          columns: count(op.columns, TAB_COLUMNS_DEFAULT).map((id) => ({ id, label: "", after: null })),
          rows: count(op.rows, TAB_ROWS_DEFAULT).map((id) => ({ id })),
          cells: {},
          rules: [],
        };
        tabs.splice(Math.max(0, Math.min(op.index ?? tabs.length, tabs.length)), 0, tab);
        copied.add(op.id);
        break;
      }
      case "renameTab":
        if (!tabs.some((tab) => tab.id === op.id) || tabNameProblem(op.name, tabs, op.id)) throw new Error("tab name");
        tabs = tabs.map((tab) => (tab.id === op.id ? { ...tab, name: op.name.trim() } : tab));
        break;
      case "moveTab": {
        const at = tabs.findIndex((tab) => tab.id === op.id);
        if (at < 0 || op.index < 0 || op.index >= tabs.length) throw new Error("move tab");
        const [tab] = tabs.splice(at, 1);
        tabs.splice(op.index, 0, tab);
        break;
      }
      case "deleteTab":
        if (!tabs.some((tab) => tab.id === op.id)) throw new Error("missing tab");
        tabs = tabs.filter((tab) => tab.id !== op.id);
        break;
      default:
        applyInSheet(sheetOf(op.tab), op, op.tab !== undefined);
    }
  }
  return { ...main, tabs };
}

function applyInSheet(next: SheetBody, op: Exclude<SheetOp, { op: "addTab" | "renameTab" | "moveTab" | "deleteTab" }>, free: boolean) {
  {
    switch (op.op) {
      case "addColumn":
        if (next.columns.some((column) => column.id === op.id)) throw new Error("duplicate column");
        if (free) {
          // Letter order: right after `after`, or first.
          const at = op.after ? next.columns.findIndex((column) => OPERATOR_COLUMN + column.id === op.after) : -1;
          if (op.after && at < 0) throw new Error("missing column");
          next.columns.splice(at + 1, 0, { id: op.id, label: (op.label ?? "").trim(), after: null });
        } else next.columns.push({ id: op.id, label: op.label.trim(), after: op.after ?? null });
        break;
      case "updateColumn":
        next.columns = next.columns.map((column) => (column.id === op.id ? { ...column, label: op.label.trim() } : column));
        break;
      case "deleteColumn": {
        const key = OPERATOR_COLUMN + op.id;
        next.columns = next.columns
          .filter((column) => column.id !== op.id)
          .map((column) => (column.after === key ? { ...column, after: null } : column));
        for (const cell of Object.keys(next.cells)) if (cell.split("|")[1] === key) delete next.cells[cell];
        next.rules = next.rules.filter((rule) => rule.col !== key);
        break;
      }
      case "addRow": {
        if (next.rows.some((row) => row.id === op.id)) throw new Error("duplicate row");
        const index = op.index ?? next.rows.length;
        next.rows.splice(Math.max(0, Math.min(index, next.rows.length)), 0, { id: op.id });
        break;
      }
      case "deleteRow": {
        next.rows = next.rows.filter((row) => row.id !== op.id);
        const key = OPERATOR_ROW + op.id;
        for (const cell of Object.keys(next.cells)) if (cell.split("|")[0] === key) delete next.cells[cell];
        break;
      }
      case "setCell": {
        if (free && (!op.row.startsWith(OPERATOR_ROW) || !next.rows.some((row) => OPERATOR_ROW + row.id === op.row) || !next.columns.some((column) => OPERATOR_COLUMN + column.id === op.col))) {
          throw new Error("missing cell");
        }
        const key = cellKey(op.row, op.col);
        const cell: SheetCell = { ...next.cells[key] };
        if ("value" in op) {
          if (op.value) cell.v = op.value;
          else delete cell.v;
        }
        if ("format" in op) {
          const format = cleanFormat(op.format);
          if (format) cell.f = format;
          else delete cell.f;
        }
        if (cell.v === undefined && cell.f === undefined) delete next.cells[key];
        else next.cells[key] = cell;
        break;
      }
      case "setRules":
        next.rules = [...op.rules];
        break;
    }
  }
}

/** Drops false flags and empty values; null when nothing is left. */
export function cleanFormat(format: CellFormat | null | undefined): CellFormat | null {
  if (!format) return null;
  const out: CellFormat = {};
  for (const flag of ["b", "i", "s", "u"] as const) if (format[flag]) out[flag] = true;
  if (format.color) out.color = format.color;
  if (format.fill) out.fill = format.fill;
  if (format.align) out.align = format.align;
  return Object.keys(out).length > 0 ? out : null;
}

function parseSheet(value: unknown): RosterSheet {
  if (!isRecord(value) || typeof value.version !== "number" || !isRecord(value.doc)) {
    throw new ApiError({ status: 200, code: "UNEXPECTED" });
  }
  const body = parseBody(value.doc);
  const tabs = Array.isArray(value.doc.tabs)
    ? value.doc.tabs.filter(isRecord).flatMap((tab) =>
        typeof tab.id === "string" && typeof tab.name === "string" ? [{ id: tab.id, name: tab.name, ...parseBody(tab) }] : [],
      )
    : [];
  return {
    doc: { ...body, tabs },
    version: value.version,
    updatedAt: typeof value.updatedAt === "string" ? value.updatedAt : null,
    updatedByDisplayName: typeof value.updatedByDisplayName === "string" ? value.updatedByDisplayName : null,
  };
}

function parseBody(doc: Record<string, unknown>): SheetBody {
  const columns = Array.isArray(doc.columns)
    ? doc.columns.filter(isRecord).flatMap((column) =>
        typeof column.id === "string" && typeof column.label === "string"
          ? [{ id: column.id, label: column.label, after: typeof column.after === "string" ? column.after : null }]
          : [],
      )
    : [];
  const rows = Array.isArray(doc.rows)
    ? doc.rows.filter(isRecord).flatMap((row) => (typeof row.id === "string" ? [{ id: row.id }] : []))
    : [];
  const cells: Record<string, SheetCell> = {};
  if (isRecord(doc.cells)) {
    for (const [key, raw] of Object.entries(doc.cells)) {
      if (!isRecord(raw)) continue;
      const cell: SheetCell = {};
      if (typeof raw.v === "string") cell.v = raw.v;
      const format = isRecord(raw.f) ? cleanFormat(raw.f as CellFormat) : null;
      if (format) cell.f = format;
      if (cell.v !== undefined || cell.f !== undefined) cells[key] = cell;
    }
  }
  const rules = Array.isArray(doc.rules)
    ? doc.rules.filter(isRecord).flatMap((rule) =>
        typeof rule.id === "string" && typeof rule.col === "string" && typeof rule.op === "string"
          ? [
              {
                id: rule.id,
                col: rule.col,
                op: rule.op as SheetRuleOp,
                value: typeof rule.value === "string" ? rule.value : "",
                ...(typeof rule.color === "string" ? { color: rule.color } : {}),
                ...(typeof rule.fill === "string" ? { fill: rule.fill } : {}),
                ...(rule.b === true ? { b: true } : {}),
              },
            ]
          : [],
      )
    : [];
  return { columns, rows, cells, rules };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
