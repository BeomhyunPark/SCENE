import type { ApplicationTable } from "../../api/applications";
import {
  applyOps,
  cellKey,
  cleanFormat,
  newSheetId,
  OPERATOR_COLUMN,
  OPERATOR_ROW,
  ROSTER_TAB_NAME,
  TAB_COLUMNS_DEFAULT,
  TAB_ROWS_DEFAULT,
  tabNameProblem,
  TABS_MAX,
  type CellFormat,
  type SheetBody,
  type SheetOp,
  type SheetRule,
  type SheetRuleOp,
  type SheetTab,
} from "../../api/rosterSheet";
import type { ChatColumn, ChatFormat, ChatMadeTab, ChatProposal, ChatRule, ChatSheet, ChatTurn } from "../../api/sheetChat";
import { findingsFor } from "../../ai/fieldPrivacy/localRules";
import { address, columnIndex, columnLetter, formatNumber, FUNCTIONS, parse, rewriteRefs, shiftFormula, tokenize, toText, type Scalar } from "./formula";
import type { ColumnDef } from "./model";
import { layoutOf, operatorKey, ROSTER_TAB, tabWorkbook, toStored, type Layout, type SheetRowRef, type Tabs, type Workbook } from "./sheet";
import { FILL_COLORS, TEXT_COLORS } from "./sheetPalette";

/**
 * 시트 AI (#856): what goes to the model, the check of what comes back, and the operations
 * "시트에 넣기" sends. The model sees letters, labels, types, a value summary per column and a few
 * pseudonymous rows; formulas are computed here on the real data. The server applies the same rules
 * again (SheetContext.java), so keep the two lists together.
 */

/** Types whose values never go out: the name, free text, the operation memo. */
const PRIVATE_TYPES = new Set(["person", "text", "memo"]);
/** Labels that name personal information, on top of the fieldPrivacy keywords. */
const PRIVATE_LABELS = ["이름", "성명", "연락처", "전화", "휴대폰", "핸드폰", "이메일", "메일", "주소", "메모", "생년월일", "생일", "보호자", "주민", "여권"];
export const VALUES_MAX = 30;
export const VALUE_LENGTH_MAX = 40;
export const SHEET_DISTINCT_MAX = 10;
export const SAMPLES_MAX = 5;
export const HIDDEN = "(비공개)";

const normalize = (value: string) => value.normalize("NFC").toLowerCase().replace(/[\s\p{P}\p{S}]/gu, "");

/**
 * Short-text questions that are categories, not free text: 또래 (COHORT) and the 소속 presets 중그룹·셀.
 * They go out as type "category" and keep their value summary; every other text answer does not.
 */
const CATEGORY_SYSTEM_KEYS = new Set(["COHORT"]);
const CATEGORY_PRESET_KEYS = new Set(["MIDDLE_GROUP", "CELL"]);

export function chatTypeOf(column: ColumnDef, table: ApplicationTable): string {
  if (column.type !== "text") return column.type;
  const question = table.columns.find((item) => item.fieldId === column.id);
  if (question && (CATEGORY_SYSTEM_KEYS.has(question.systemKey ?? "") || CATEGORY_PRESET_KEYS.has(question.presetKey ?? ""))) return "category";
  return "text";
}

export function privateColumn(column: ColumnDef, table: ApplicationTable): boolean {
  if (PRIVATE_TYPES.has(chatTypeOf(column, table))) return true;
  const question = table.columns.find((item) => item.fieldId === column.id);
  if (question && (question.contact || question.systemKey === "NAME" || question.systemKey === "PHONE")) return true;
  if (findingsFor(column.label).length > 0) return true;
  const label = normalize(column.label);
  return PRIVATE_LABELS.some((word) => label.includes(normalize(word)));
}

/**
 * The values of a cell as they may go out. A choice question's own options keep their text; anything
 * else (the "기타" answer a participant typed) becomes "기타", so free text never goes out.
 */
function partsOf(column: ColumnDef, text: string, table: ApplicationTable): string[] {
  const split = column.type === "multi" ? text.split(/,\s*/) : [text];
  const question = table.columns.find((item) => item.fieldId === column.id);
  const options = question?.config.options;
  if ((column.type !== "choice" && column.type !== "multi") || !options || options.length === 0) return split;
  const labels = new Set(options.map((option) => option.label));
  return split.map((part) => (labels.has(part) ? part : OTHER));
}

export const OTHER = "기타";

/**
 * Every value a column may hold when the app fixes them (#869): 현재 상태's three words (the column's
 * own options, FIELD_STATE_LABELS) and a choice question's options. Groups, rooms and typed answers
 * grow as operators add them, so they have none: the model lists those with UNIQUE.
 */
function optionsOf(column: ColumnDef, table: ApplicationTable): string[] | null {
  if (column.type === "status") return column.options?.map((option) => option.label) ?? null;
  if (column.type !== "choice" && column.type !== "multi") return null;
  const question = table.columns.find((item) => item.fieldId === column.id);
  const labels = question?.config.options?.map((option) => option.label) ?? [];
  if (labels.length === 0 || labels.length > VALUES_MAX || labels.some((label) => label.length > VALUE_LENGTH_MAX)) return null;
  return labels;
}

/** The sheet as the model may see it, in the reader's letter order. */
export function chatSheetOf(book: Workbook, columns: readonly ColumnDef[], table: ApplicationTable, tabs: readonly SheetTab[] = []): ChatSheet {
  const byId = new Map(columns.map((column) => [column.id, column]));
  const participantKeys = book.layout.rowKeys.filter((key) => !key.startsWith(OPERATOR_ROW));
  const operatorRows = book.layout.rowKeys.length - participantKeys.length;
  const ordered = book.layout.colIds.map((id, index) => ({ id, index, column: byId.get(id) }));
  const out: ChatColumn[] = [];
  const kept = new Map<string, Set<string>>();
  for (const { id, index, column } of ordered) {
    const label = column?.label ?? id;
    const type = column ? chatTypeOf(column, table) : "sheet";
    const counts = new Map<string, number>();
    let blank = 0;
    for (const key of participantKeys) {
      const text = book.display(key, id).trim();
      if (!text) {
        blank++;
        continue;
      }
      for (const part of column ? partsOf(column, text, table) : [text]) counts.set(part, (counts.get(part) ?? 0) + 1);
    }
    const values = [...counts].map(([value, count]) => ({ value, count }));
    const keep =
      column !== undefined &&
      !privateColumn(column, table) &&
      values.length <= (type === "sheet" ? SHEET_DISTINCT_MAX : VALUES_MAX) &&
      values.every((item) => item.value.length <= VALUE_LENGTH_MAX);
    if (keep) kept.set(id, new Set(values.map((item) => item.value)));
    const options = column && !privateColumn(column, table) ? optionsOf(column, table) : null;
    out.push({ letter: columnLetter(index), label, type, values: keep ? values : null, blank, distinct: values.length, options });
  }
  const samples = participantKeys.slice(0, SAMPLES_MAX).map((key, row) =>
    ordered.map(({ id, column }) => {
      if (column?.type === "person") return `참가자${row + 1}`;
      const text = book.display(key, id).trim();
      if (!text) return "";
      const allowed = kept.get(id);
      if (!allowed || !column) return HIDDEN;
      const shown = partsOf(column, text, table);
      return shown.every((part) => allowed.has(part)) ? shown.join(", ") : HIDDEN;
    }),
  );
  return { participantRows: participantKeys.length, operatorRows, columns: out, samples, tabs: tabs.map((tab) => tab.name) };
}

/**
 * A CELLS table asked for when the sheet had `from` rows, placed under a sheet that now has `to`:
 * references into the table's own rows move with it; references to the sheet above stay.
 */
export function rebase(proposal: ChatProposal, from: number, to: number): ChatProposal {
  if (proposal.kind !== "CELLS" || from === to) return proposal;
  const move = (text: string) =>
    text.startsWith("=")
      ? "=" +
        rewriteRefs(text.slice(1), ({ col, row, absCol, absRow, sheet, prefix }) => {
          const letter = `${prefix}${absCol ? "$" : ""}${columnLetter(col)}`;
          if (row === null) return letter;
          const own = sheet === null || sheet.trim().toLowerCase() === ROSTER_TAB_NAME.toLowerCase();
          return `${letter}${absRow ? "$" : ""}${(own && row >= from ? row + to - from : row) + 1}`;
        })
      : text;
  return { ...proposal, cells: proposal.cells.map((row) => row.map(move)) };
}


/**
 * The proposal with its references to the 참가자 columns moved from the order they were asked for
 * (`from`, column ids) to the sheet's order now (DEC-162): a column shown, hidden or moved since then
 * has another letter. A column that is gone reads #REF!. Rows from `base` down are the table's own.
 */
export function followColumns(proposal: ChatProposal, from: readonly string[], base: number, book: Workbook): ChatProposal {
  if (proposal.kind === "ANSWER" || proposal.kind === "NONE") return proposal;
  if (proposal.kind === "COLUMN") return { ...proposal, formula: moveColumns(proposal.formula, from, book, () => true) };
  const own = proposal.kind === "CELLS" ? (row: number | null) => row === null || row < base : () => false;
  return { ...proposal, cells: proposal.cells.map((row) => row.map((text) => moveColumns(text, from, book, own))) };
}

/** `own` says whether a reference without a tab name is to the 참가자 sheet. */
function moveColumns(text: string, from: readonly string[], book: Workbook, own: (row: number | null) => boolean): string {
  const { colIds, colAt } = book.layout;
  if (!text.startsWith("=") || (from.length === colIds.length && from.every((id, index) => id === colIds[index]))) return text;
  return (
    "=" +
    rewriteRefs(text.slice(1), ({ col, row, absCol, absRow, sheet, prefix }) => {
      const roster = sheet === null ? own(row) : sameName(sheet, ROSTER_TAB_NAME);
      const to = roster ? colAt.get(from[col] ?? "") : col;
      if (to === undefined) return null;
      const letter = `${prefix}${absCol ? "$" : ""}${columnLetter(to)}`;
      return row === null ? letter : `${letter}${absRow ? "$" : ""}${row + 1}`;
    }).replaceAll("#REF!:#REF!", "#REF!")
  );
}

/** The proposals that write in a tab: a new one, or one that is there (#869). */
type TabProposal = Extract<ChatProposal, { kind: "TAB" | "EDIT_TAB" }>;

const isTabProposal = (proposal: ChatProposal): proposal is TabProposal => proposal.kind === "TAB" || proposal.kind === "EDIT_TAB";

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The tab an EDIT_TAB names, by its name now (any case), or null. */
export function editedTab(proposal: ChatProposal, tabs: readonly SheetTab[]): SheetTab | null {
  if (proposal.kind !== "EDIT_TAB") return null;
  return tabs.find((tab) => sameName(tab.name, proposal.tabName)) ?? null;
}

/** The name a tab proposal leaves the tab with. */
export function tabNameOf(proposal: ChatProposal, tabs: readonly SheetTab[]): string {
  if (proposal.kind === "TAB") return newTabName(proposal.tabName, tabs);
  if (proposal.kind !== "EDIT_TAB") return "";
  const tab = editedTab(proposal, tabs);
  const renamed = proposal.newTabName.trim();
  if (!tab) return proposal.tabName;
  return renamed && !sameName(renamed, tab.name) ? newTabName(renamed, tabs.filter((other) => other.id !== tab.id)) : tab.name;
}

/** Every formula of the proposal with the address it lands on. */
export function formulasOf(proposal: ChatProposal, book: Workbook): { at: string; formula: string }[] {
  if (proposal.kind === "COLUMN") return [{ at: "1", formula: proposal.formula }];
  if (proposal.kind !== "CELLS" && !isTabProposal(proposal)) return [];
  // A table goes under the sheet; a tab starts at its own A1.
  const base = proposal.kind === "CELLS" ? book.layout.rowKeys.length : 0;
  return proposal.cells.flatMap((row, r) =>
    row.flatMap((text, c) => (text.startsWith("=") ? [{ at: address(c, base + r), formula: text }] : [])),
  );
}

/**
 * Ranges over the participants as whole columns (#869): 참가자!H1:H40 misses the next participant,
 * 참가자!H:H does not. In a tab every range on 참가자 becomes its columns; in a table under the sheet,
 * a range from row 1 to the last participant (or below) does, unless the table writes text in that
 * column (its own labels would be counted).
 */
export function wholeColumns(proposal: ChatProposal, book: Workbook): ChatProposal {
  if (proposal.kind !== "CELLS" && !isTabProposal(proposal)) return proposal;
  const participants = book.layout.rowKeys.filter((key) => !key.startsWith(OPERATOR_ROW)).length;
  const sheetRows = book.layout.rowKeys.length;
  const labelled = new Set<number>();
  if (proposal.kind === "CELLS") proposal.cells.forEach((row) => row.forEach((text, c) => text && !text.startsWith("=") && labelled.add(c)));
  const fix = (text: string): string => {
    if (!text.startsWith("=")) return text;
    const source = text.slice(1);
    let found: ReturnType<typeof tokenize>;
    try {
      found = tokenize(source);
    } catch {
      return text;
    }
    const { tokens, spans } = found;
    let out = "";
    let last = 0;
    for (let i = 0; i + 2 < tokens.length; i++) {
      const a = tokens[i];
      const b = tokens[i + 2];
      if (a.t !== "ref" || tokens[i + 1].t !== ":" || b.t !== "ref") continue;
      const roster = a.sheet !== undefined && sameName(a.sheet, ROSTER_TAB_NAME);
      const c1 = Math.min(a.col, b.col);
      const c2 = Math.max(a.col, b.col);
      let whole = roster;
      if (proposal.kind === "CELLS") {
        const bottom = Math.max(a.row, b.row);
        const crossesLabels = Array.from({ length: c2 - c1 + 1 }, (_, k) => c1 + k).some((c) => labelled.has(c));
        whole =
          (a.sheet === undefined || roster) && participants > 0 && Math.min(a.row, b.row) === 0 && bottom >= participants - 1 && bottom < sheetRows && !crossesLabels;
      }
      if (!whole) continue;
      out += source.slice(last, spans[i][0]) + `${a.prefix}${a.absCol ? "$" : ""}${columnLetter(c1)}:${b.absCol ? "$" : ""}${columnLetter(c2)}`;
      last = spans[i + 2][1];
      i += 2;
    }
    return last === 0 ? text : "=" + out + source.slice(last);
  };
  return { ...proposal, cells: proposal.cells.map((row) => row.map(fix)) };
}

/**
 * Why the proposal cannot go on this sheet, or null. Every formula must parse in formula.ts, name
 * only its functions and point at columns that exist; an EDIT_TAB names a tab that is there and fits it.
 */
export function proposalProblem(proposal: ChatProposal, book: Workbook): string | null {
  if (proposal.kind === "ANSWER" || proposal.kind === "NONE") return null;
  const colCount = book.layout.colIds.length;
  if (proposal.kind === "CELLS" && proposal.cells.some((row) => row.length > colCount)) return "표가 시트보다 넓어요.";
  if (proposal.kind === "TAB" && (proposal.cells.length > TAB_ROWS_DEFAULT || proposal.cells.some((row) => row.length > TAB_COLUMNS_DEFAULT))) {
    return `새 탭은 ${TAB_COLUMNS_DEFAULT}열 ${TAB_ROWS_DEFAULT}행까지예요.`;
  }
  // Columns a reference without a tab name may point at: the sheet, or the tab's own.
  let ownColumns = proposal.kind === "TAB" ? TAB_COLUMNS_DEFAULT : colCount;
  if (proposal.kind === "EDIT_TAB") {
    const link = book.layout.tabs?.byName(proposal.tabName);
    if (!link || link.id === ROSTER_TAB) return `없는 탭 ${proposal.tabName}`;
    const { colIds, rowKeys } = link.book.layout;
    if (proposal.cells.length > rowKeys.length || proposal.cells.some((row) => row.length > colIds.length)) {
      return `${link.name} 탭은 ${colIds.length}열 ${rowKeys.length}행이에요.`;
    }
    ownColumns = colIds.length;
  }
  for (const { at, formula } of formulasOf(proposal, book)) {
    const source = formula.slice(1);
    let tokens: ReturnType<typeof tokenize>["tokens"];
    try {
      parse(source);
      ({ tokens } = tokenize(source));
    } catch {
      return `${at} ${formula}: 수식 문법 오류`;
    }
    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i];
      if (token.t === "name") {
        if (tokens[i + 1]?.t !== "(") return `${at} ${formula}: 모르는 이름 ${token.v}`;
        if (!FUNCTIONS[token.v]) return `${at} ${formula}: 지원하지 않는 함수 ${token.v}`;
      }
      if (token.t !== "ref" && token.t !== "colref") continue;
      let limit = ownColumns;
      if (token.sheet !== undefined) {
        const link = book.layout.tabs?.byName(token.sheet) ?? (sameName(token.sheet, ROSTER_TAB_NAME) ? { book } : null);
        if (!link) return `${at} ${formula}: 없는 탭 ${token.sheet}`;
        limit = link.book.layout.colIds.length;
      }
      if (token.col >= limit) return `${at} ${formula}: 없는 열 ${columnLetter(token.col)}`;
    }
  }
  return null;
}

/** The name a new tab takes: the proposed one, or with " 2", " 3"… when the sheet already has it. */
export function newTabName(name: string, tabs: readonly SheetTab[]): string {
  const clean = name.replace(/[!'[\]\p{Cc}]/gu, "").trim().slice(0, 40) || "새 탭";
  if (!tabNameProblem(clean, tabs)) return clean;
  for (let n = 2; n < 100; n++) {
    const next = `${clean} ${n}`;
    if (!tabNameProblem(next, tabs)) return next;
  }
  return clean;
}

/** The linked tabs as a tab sees them, with `self` (a tab not linked yet) and 참가자 always found. */
function linkedTabs(book: Workbook, self?: { id: string; name: string; book: Workbook }): Tabs {
  const roster = { id: ROSTER_TAB, name: ROSTER_TAB_NAME, book };
  return {
    byName: (name) =>
      self && sameName(name, self.name) ? self : (book.layout.tabs?.byName(name) ?? (sameName(name, ROSTER_TAB_NAME) ? roster : null)),
    byId: (id) => (self && id === self.id ? self : (book.layout.tabs?.byId(id) ?? (id === ROSTER_TAB ? roster : null))),
  };
}

const RULE_OPS = new Set<SheetRuleOp>(["empty", "notEmpty", "eq", "neq", "contains", "notContains", "gt", "gte", "lt", "lte"]);
const RANGE = /^([A-Z]{1,2})([0-9]{1,3})(?::([A-Z]{1,2})([0-9]{1,3}))?$/;
const palette = (value: string, colors: readonly string[]) => (colors.includes(value.trim().toLowerCase()) ? value.trim().toLowerCase() : "");

/** A chat format as the sheet's own, over what the cell had; only the sheet's colours (#869). */
function formatOver(before: CellFormat | null | undefined, format: ChatFormat): CellFormat | null {
  const fill = palette(format.fill, FILL_COLORS);
  const color = palette(format.color, TEXT_COLORS);
  const align = format.align === "left" || format.align === "center" || format.align === "right" ? format.align : undefined;
  return cleanFormat({ ...before, ...(format.bold ? { b: true } : {}), ...(fill ? { fill } : {}), ...(color ? { color } : {}), ...(align ? { align } : {}) });
}

/**
 * The cell, format and rule operations a TAB or EDIT_TAB makes in `tab` (#869), with their undo.
 * Content rewrites the rectangle the proposal fills, and clears what this conversation wrote there
 * before (`previous`) outside it; anything else in the tab stays. Formats lay over the cells' own.
 */
function tabWrites(
  tab: SheetTab,
  proposal: TabProposal,
  layout: Layout,
  previous: readonly (readonly string[])[] = [],
): { forward: SheetOp[]; backward: SheetOp[] } {
  type Write = { row: string; col: string; value?: string | null; format?: CellFormat | null };
  const writes = new Map<string, Write>();
  const touch = (r: number, c: number): Write | null => {
    if (r < 0 || c < 0 || r >= tab.rows.length || c >= tab.columns.length) return null;
    const row = OPERATOR_ROW + tab.rows[r].id;
    const col = OPERATOR_COLUMN + tab.columns[c].id;
    const key = cellKey(row, col);
    let write = writes.get(key);
    if (!write) writes.set(key, (write = { row, col }));
    return write;
  };
  const { cells } = proposal;
  if (cells.length > 0) {
    const width = Math.max(...cells.map((row) => row.length));
    for (let r = 0; r < cells.length; r++) {
      for (let c = 0; c < width; c++) {
        const write = touch(r, c);
        if (write) write.value = toStored(cells[r][c] ?? "", layout) || null;
      }
    }
    previous.forEach((row, r) =>
      row.forEach((_text, c) => {
        if (r < cells.length && c < width) return;
        const write = touch(r, c);
        if (write && tab.cells[cellKey(write.row, write.col)]?.v) write.value = null;
      }),
    );
  }
  for (const format of proposal.formats) {
    const match = RANGE.exec(format.range.trim().toUpperCase());
    if (!match) continue;
    const [c1, c2] = [columnIndex(match[1]), columnIndex(match[3] ?? match[1])].sort((a, b) => a - b);
    const [r1, r2] = [Number(match[2]) - 1, Number(match[4] ?? match[2]) - 1].sort((a, b) => a - b);
    for (let r = r1; r <= Math.min(r2, tab.rows.length - 1); r++) {
      for (let c = c1; c <= Math.min(c2, tab.columns.length - 1); c++) {
        const write = touch(r, c);
        if (!write) continue;
        const before = write.format !== undefined ? write.format : tab.cells[cellKey(write.row, write.col)]?.f;
        write.format = formatOver(before, format);
      }
    }
  }
  const at = { tab: tab.id };
  const forward: SheetOp[] = [];
  const backward: SheetOp[] = [];
  for (const [key, write] of writes) {
    const before = tab.cells[key];
    const value = "value" in write ? { value: write.value } : {};
    const format = "format" in write ? { format: write.format } : {};
    if ((write.value ?? null) === (before?.v ?? null) && !("format" in write)) continue;
    forward.push({ op: "setCell", ...at, row: write.row, col: write.col, ...value, ...format });
    backward.push({ op: "setCell", ...at, row: write.row, col: write.col, value: before?.v ?? null, format: before?.f ?? null });
  }
  const rules = proposal.rules.flatMap((rule: ChatRule): SheetRule[] => {
    const c = /^[A-Z]{1,2}$/i.test(rule.column.trim()) ? columnIndex(rule.column.trim()) : -1;
    if (c < 0 || c >= tab.columns.length || !RULE_OPS.has(rule.op as SheetRuleOp)) return [];
    const fill = palette(rule.fill, FILL_COLORS);
    const color = palette(rule.color, TEXT_COLORS);
    if (!fill && !color && !rule.bold) return [];
    return [
      {
        id: newSheetId(),
        col: OPERATOR_COLUMN + tab.columns[c].id,
        op: rule.op as SheetRuleOp,
        value: rule.value.slice(0, 200),
        ...(fill ? { fill } : {}),
        ...(color ? { color } : {}),
        ...(rule.bold ? { b: true } : {}),
      },
    ];
  });
  if (rules.length > 0) {
    const ruled = new Set(rules.map((rule) => rule.col));
    forward.push({ op: "setRules", ...at, rules: [...tab.rules.filter((rule) => !ruled.has(rule.col)), ...rules] });
    backward.push({ op: "setRules", ...at, rules: tab.rules });
  }
  return { forward, backward };
}

/**
 * The operations of "적용" and their undo. CELLS: new operator rows under the sheet, the table from
 * column A. COLUMN: a new operator column after the last shown one, the formula moved down to every
 * participant row. TAB: a new tab filled from A1 (#855). EDIT_TAB: the tab it names rewritten,
 * restyled or renamed (#869); `previous` is what this conversation last wrote there. Formulas are
 * stored with ids, as when the operator types them. Null when it cannot go on: a 21st tab, or a tab
 * that is gone.
 */
export function planOf(
  proposal: ChatProposal,
  book: Workbook,
  lastShown: string | null,
  tabs: readonly SheetTab[] = [],
  previous?: readonly (readonly string[])[],
): { forward: SheetOp[]; backward: SheetOp[]; tabId?: string } | null {
  const { colIds, rowKeys } = book.layout;
  if (proposal.kind === "TAB") {
    if (tabs.length >= TABS_MAX) return null;
    // A blank tab whose column and row ids are "1", "2", …: the same request fills it (#855).
    const id = newSheetId();
    const width = Math.max(TAB_COLUMNS_DEFAULT, ...proposal.cells.map((row) => row.length));
    const height = Math.max(TAB_ROWS_DEFAULT, proposal.cells.length);
    const name = newTabName(proposal.tabName, tabs);
    const tab: SheetTab = {
      id,
      name,
      columns: Array.from({ length: width }, (_, i) => ({ id: String(i + 1), label: "", after: null })),
      rows: Array.from({ length: height }, (_, i) => ({ id: String(i + 1) })),
      cells: {},
      rules: [],
    };
    const own = tabWorkbook(tab).book;
    own.layout.tab = id;
    own.layout.tabs = linkedTabs(book, { id, name, book: own });
    const { forward } = tabWrites(tab, proposal, own.layout);
    return { forward: [{ op: "addTab", id, name, columns: width, rows: height }, ...forward], backward: [{ op: "deleteTab", id }], tabId: id };
  }
  if (proposal.kind === "EDIT_TAB") {
    const tab = editedTab(proposal, tabs);
    if (!tab) return null;
    const own = tabWorkbook(tab).book;
    own.layout.tab = tab.id;
    own.layout.tabs = linkedTabs(book, { id: tab.id, name: tab.name, book: own });
    const { forward, backward } = tabWrites(tab, proposal, own.layout, previous);
    const name = tabNameOf(proposal, tabs);
    if (name !== tab.name) {
      forward.push({ op: "renameTab", id: tab.id, name });
      backward.unshift({ op: "renameTab", id: tab.id, name: tab.name });
    }
    return { forward, backward, tabId: tab.id };
  }
  if (proposal.kind === "CELLS") {
    const ids = proposal.cells.map(() => newSheetId());
    const layout = layoutOf([...colIds], [...rowKeys, ...ids.map((id) => OPERATOR_ROW + id)]);
    const forward: SheetOp[] = ids.map((id) => ({ op: "addRow", id }));
    proposal.cells.forEach((row, r) =>
      row.forEach((text, c) => {
        if (!text) return;
        forward.push({ op: "setCell", row: OPERATOR_ROW + ids[r], col: colIds[c], value: toStored(text, layout) });
      }),
    );
    return { forward, backward: ids.map((id) => ({ op: "deleteRow", id })) };
  }
  if (proposal.kind === "COLUMN") {
    const id = newSheetId();
    const forward: SheetOp[] = [{ op: "addColumn", id, label: proposal.columnLabel.slice(0, 100), after: lastShown }];
    rowKeys.forEach((key, row) => {
      if (key.startsWith(OPERATOR_ROW)) return;
      forward.push({ op: "setCell", row: key, col: OPERATOR_COLUMN + id, value: toStored(shiftFormula(proposal.formula, 0, row), book.layout) });
    });
    return { forward, backward: [{ op: "deleteColumn", id }] };
  }
  return null;
}

export type PreviewCell = { text: string; formula: boolean; format?: CellFormat };

/** Rows of a tab a preview shows at most. */
export const PREVIEW_ROWS_MAX = 40;

const display = (value: Scalar) => (typeof value === "number" ? formatNumber(value) : toText(value));

/**
 * The proposal's values on the real data, before anything is written: its operations run on a copy
 * of the sheet, read as the sheet will read them (lists spill, tabs show their formats). A tab shows
 * every row and column that holds something, up to PREVIEW_ROWS_MAX rows.
 */
export function previewOf(
  proposal: ChatProposal,
  book: Workbook,
  tabs: readonly SheetTab[] = [],
  previous?: readonly (readonly string[])[],
  sampleRows = 3,
): PreviewCell[][] {
  const plan = planOf(proposal, book, null, tabs, previous);
  if (!plan) return [];
  const main: SheetBody = book.doc;
  let after: ReturnType<typeof applyOps>;
  try {
    after = applyOps({ columns: main.columns, rows: main.rows, cells: main.cells, rules: main.rules, tabs: [...tabs] }, plan.forward);
  } catch {
    return [];
  }
  const { colIds, rowKeys } = book.layout;
  if (proposal.kind === "COLUMN") {
    const add = plan.forward[0];
    const colId = OPERATOR_COLUMN + (add.op === "addColumn" ? add.id : "");
    const next = book.withDoc(after, [...colIds, colId], book.rows);
    const participants = rowKeys.filter((key) => !key.startsWith(OPERATOR_ROW));
    return participants.slice(0, sampleRows).map((key, row) => [
      { text: `${row + 1}행`, formula: false },
      { text: display(next.value(key, colId)), formula: true },
    ]);
  }
  if (proposal.kind === "CELLS") {
    const added: SheetRowRef[] = plan.forward.flatMap((op, index) =>
      op.op === "addRow" ? [{ kind: "operator" as const, key: operatorKey(op.id), id: op.id, number: rowKeys.length + index + 1 }] : [],
    );
    const next = book.withDoc(after, colIds, [...book.rows, ...added]);
    return proposal.cells.map((row, r) => row.map((text, c) => ({ text: display(next.value(added[r].key, colIds[c])), formula: text.startsWith("=") })));
  }
  const tab = after.tabs.find((item) => item.id === plan.tabId);
  if (!tab) return [];
  const own = tabWorkbook(tab).book;
  own.layout.tab = tab.id;
  own.layout.tabs = linkedTabs(book, { id: tab.id, name: tab.name, book: own });
  const grid = own.layout.rowKeys.slice(0, PREVIEW_ROWS_MAX).map((key) =>
    own.layout.colIds.map((id): PreviewCell => {
      const text = display(own.value(key, id));
      const format = own.format(key, id);
      return { text, formula: own.isFormula(key, id) || (text !== "" && own.raw(key, id) === ""), ...(format ? { format } : {}) };
    }),
  );
  const filled = (cell: PreviewCell) => cell.text !== "";
  const height = grid.reduce((last, row, r) => (row.some(filled) ? r + 1 : last), 0);
  const width = grid.reduce((last, row) => Math.max(last, row.reduce((end, cell, c) => (filled(cell) ? c + 1 : end), 0)), 0);
  return grid.slice(0, height).map((row) => row.slice(0, width));
}

/** Earlier turns sent with an ask (#869); the server shortens the older ones further. */
export const HISTORY_SENT = 20;
/** Tabs this conversation made or changed whose cells go with an ask (#869). */
export const MADE_TABS_SENT = 5;

/** A turn of the panel as the history reads it. */
/** The cells the model last wrote in a tab, and the sheet's columns their formulas were written for. */
export type MadeCells = { cells: string[][]; cols: string[] };

export type AskedTurn = { message: string; state: string; proposal?: ChatProposal; tabName?: string };

/**
 * The earlier turns that came back (#869): the ask, what kind of answer, its words and the tab it
 * named. Nothing read from the sheet goes in.
 */
export function historyOf(turns: readonly AskedTurn[], tabs: readonly SheetTab[]): ChatTurn[] {
  return turns
    .filter((turn) => turn.proposal && (turn.state === "ready" || turn.state === "applied"))
    .slice(-HISTORY_SENT)
    .map((turn) => {
      const proposal = turn.proposal!;
      return {
        ask: turn.message,
        kind: proposal.kind,
        summary: proposal.summary,
        tabName: turn.tabName ?? tabNameOf(proposal, tabs),
        applied: turn.state === "applied",
      };
    });
}

/** The tabs this conversation made or changed that are still there, under their names now. */
export function madeTabsOf(made: ReadonlyMap<string, MadeCells>, tabs: readonly SheetTab[], book: Workbook): ChatMadeTab[] {
  return [...made]
    .flatMap(([id, { cells, cols }]) => {
      const tab = tabs.find((item) => item.id === id);
      return tab ? [{ name: tab.name, cells: cells.map((row) => row.map((text) => moveColumns(text, cols, book, () => false))) }] : [];
    })
    .slice(-MADE_TABS_SENT);
}
