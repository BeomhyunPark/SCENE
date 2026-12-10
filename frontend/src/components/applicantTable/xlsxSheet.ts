import type { TableRow } from "../../api/applications";
import { groupRows, type ColumnDef } from "./model";
import { isOperatorColumn, participantKey, type SheetRowRef, type Workbook } from "./sheet";

/**
 * The 참가현황 screen as a plain grid of text for the .xlsx download (#846). It reads the same
 * `ColumnDef.text` the screen shows, so a column added or split later (소속 → 중그룹·셀) follows
 * with no change here, and a column the reader cannot see (연락처 without contactVisible) is not
 * in `columns` to begin with.
 */
export type SheetGridData = { header: string[]; rows: string[][]; widths: number[] };

/**
 * `columns` are the shown columns in screen order; `sorted` the rows after search, filters and
 * sorting; `groupBy` the "분류 기준" column, whose order the screen follows; `operatorRows` the
 * rows the operator added in the sheet, which the screen lists last.
 */
export function buildSheetData(input: {
  columns: readonly ColumnDef[];
  sorted: readonly TableRow[];
  groupBy: ColumnDef | null;
  operatorRows: readonly SheetRowRef[];
  book: Pick<Workbook, "display">;
}): SheetGridData {
  const { columns, sorted, groupBy, operatorRows, book } = input;
  const ordered = groupBy ? groupRows(sorted, groupBy).flatMap((group) => group.rows) : sorted;
  const cell = (ref: SheetRowRef, column: ColumnDef) =>
    ref.kind === "operator" || isOperatorColumn(column.id) ? book.display(ref.key, column.id) : column.text(ref.row);
  const refs: SheetRowRef[] = [
    ...ordered.map((row, index): SheetRowRef => ({ kind: "participant", key: participantKey(row), row, number: index + 1 })),
    ...operatorRows,
  ];
  const header = columns.map((column) => column.label);
  const rows = refs.map((ref) => columns.map((column) => cell(ref, column)));
  return { header, rows, widths: columns.map((_, index) => widthOf(header[index], rows.map((row) => row[index]))) };
}

const MIN_WIDTH = 8;
const MAX_WIDTH = 48;

/** Characters wide: Korean takes two, the longest cell wins, clamped so one long memo does not fill the sheet. */
export function widthOf(label: string, cells: readonly string[]): number {
  const longest = Math.max(textWidth(label), ...cells.map((text) => textWidth(text.split("\n")[0] ?? "")));
  return Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, longest + 2));
}

function textWidth(text: string): number {
  let width = 0;
  for (const char of text) width += /[\u3131-\u318e\uac00-\ud7a3\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/.test(char) ? 2 : 1;
  return width;
}

const FILE_NAME_MAX = 60;

/** `행사이름_신청자_20261117-1430.xlsx`: the CSV's rule (ApplicationExportService.fileName), Asia/Seoul clock. */
export function exportFileName(eventName: string | null | undefined, now: Date): string {
  const cleaned = (eventName ?? "")
    .replace(/[\\/:*?"<>|\p{Cc}]/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, FILE_NAME_MAX)
    .trim();
  const stamp = seoulStamp(now);
  return cleaned ? `${cleaned}_신청자_${stamp}.xlsx` : `신청자_${stamp}.xlsx`;
}

function seoulStamp(now: Date): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Seoul",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(now)
      .map((part) => [part.type, part.value]),
  );
  return `${parts.year}${parts.month}${parts.day}-${parts.hour}${parts.minute}`;
}
