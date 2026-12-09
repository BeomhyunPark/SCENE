import type { ApplicationTable } from "../../api/applications";
import { newSheetId, OPERATOR_COLUMN, OPERATOR_ROW, type SheetOp } from "../../api/rosterSheet";
import type { ChatColumn, ChatProposal, ChatSheet } from "../../api/sheetChat";
import { findingsFor } from "../../ai/fieldPrivacy/localRules";
import { address, columnLetter, evaluate, formatNumber, FUNCTIONS, parse, rewriteRefs, shiftFormula, tokenize, toText, type Resolver, type Scalar } from "./formula";
import type { ColumnDef } from "./model";
import { layoutOf, toStored, type Workbook } from "./sheet";

/**
 * 시트 AI 채팅 (#856): what goes to the model, the check of what comes back, and the operations
 * "적용" sends. The model sees letters, labels, types, a value summary per column and a few
 * pseudonymous rows; formulas are computed here on the real data. The server applies the same rules
 * again (SheetContext.java), so keep the two lists together.
 */

/** Types whose values never go out: the name, free text, the operation memo. */
const PRIVATE_TYPES = new Set(["person", "text", "memo"]);
/** Labels that name personal information, on top of the fieldPrivacy keywords. */
const PRIVATE_LABELS = ["이름", "성명", "연락처", "전화", "휴대폰", "핸드폰", "이메일", "메일", "주소", "메모", "생년월일", "생일", "보호자", "주민"];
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

/** The sheet as the model may see it, in the reader's letter order. */
export function chatSheetOf(book: Workbook, columns: readonly ColumnDef[], table: ApplicationTable): ChatSheet {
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
    out.push({ letter: columnLetter(index), label, type, values: keep ? values : null, blank, distinct: values.length });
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
  return { participantRows: participantKeys.length, operatorRows, columns: out, samples };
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
        rewriteRefs(text.slice(1), ({ col, row, absCol, absRow }) => {
          const letter = `${absCol ? "$" : ""}${columnLetter(col)}`;
          if (row === null) return letter;
          return `${letter}${absRow ? "$" : ""}${(row >= from ? row + to - from : row) + 1}`;
        })
      : text;
  return { ...proposal, cells: proposal.cells.map((row) => row.map(move)) };
}

/** Every formula of the proposal with the address it lands on. */
export function formulasOf(proposal: ChatProposal, book: Workbook): { at: string; formula: string }[] {
  if (proposal.kind === "COLUMN") return [{ at: "1", formula: proposal.formula }];
  if (proposal.kind !== "CELLS") return [];
  const base = book.layout.rowKeys.length;
  return proposal.cells.flatMap((row, r) =>
    row.flatMap((text, c) => (text.startsWith("=") ? [{ at: address(c, base + r), formula: text }] : [])),
  );
}

/**
 * Why the proposal cannot go on this sheet, or null. Every formula must parse in formula.ts, name
 * only its functions and point at columns that exist.
 */
export function proposalProblem(proposal: ChatProposal, book: Workbook): string | null {
  const colCount = book.layout.colIds.length;
  if (proposal.kind === "CELLS" && proposal.cells.some((row) => row.length > colCount)) return "표가 시트보다 넓어요.";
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
      if ((token.t === "ref" || token.t === "colref") && token.col >= colCount) return `${at} ${formula}: 없는 열 ${columnLetter(token.col)}`;
    }
  }
  return null;
}

export type PreviewCell = { text: string; formula: boolean };

/** The proposal's values on the real data, before anything is written. */
export function previewOf(proposal: ChatProposal, book: Workbook, sampleRows = 3): PreviewCell[][] {
  const display = (value: Scalar) => (typeof value === "number" ? formatNumber(value) : toText(value));
  const rowKeys = book.layout.rowKeys;
  const colIds = book.layout.colIds;
  if (proposal.kind === "COLUMN") {
    const participants = rowKeys.filter((key) => !key.startsWith(OPERATOR_ROW)).length;
    const resolver: Resolver = {
      rowCount: rowKeys.length,
      colCount: colIds.length,
      cell: (c, r, inRange) => book.value(rowKeys[r], colIds[c], inRange),
    };
    return Array.from({ length: Math.min(sampleRows, participants) }, (_, row) => [
      { text: `${row + 1}행`, formula: false },
      { text: display(evaluate(shiftFormula(proposal.formula, 0, row).slice(1), resolver)), formula: true },
    ]);
  }
  if (proposal.kind !== "CELLS") return [];
  const base = rowKeys.length;
  const cache = new Map<string, Scalar>();
  const busy = new Set<string>();
  const resolver: Resolver = {
    rowCount: base + proposal.cells.length,
    colCount: colIds.length,
    cell: (c, r, inRange) => (r < base ? book.value(rowKeys[r], colIds[c], inRange) : blockValue(r - base, c, inRange)),
  };
  function blockValue(r: number, c: number, inRange = false): Scalar {
    const key = `${r}:${c}`;
    if (cache.has(key)) return cache.get(key)!;
    if (busy.has(key)) return inRange ? null : { error: "#CIRC!" };
    const text = proposal.kind === "CELLS" ? (proposal.cells[r]?.[c] ?? "") : "";
    busy.add(key);
    const value: Scalar = text.startsWith("=") ? evaluate(text.slice(1), resolver) : text || null;
    busy.delete(key);
    cache.set(key, value);
    return value;
  }
  return proposal.cells.map((row, r) => row.map((text, c) => ({ text: display(blockValue(r, c)), formula: text.startsWith("=") })));
}

/**
 * The operations of "적용" and their undo. CELLS: new operator rows under the sheet, the table from
 * column A. COLUMN: a new operator column after the last shown one, the formula moved down to every
 * participant row. Formulas are stored with ids, as when the operator types them.
 */
export function planOf(
  proposal: ChatProposal,
  book: Workbook,
  lastShown: string | null,
): { forward: SheetOp[]; backward: SheetOp[] } | null {
  const { colIds, rowKeys } = book.layout;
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
