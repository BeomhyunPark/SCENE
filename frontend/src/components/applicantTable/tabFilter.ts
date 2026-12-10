import type { TableRow } from "../../api/applications";
import { columnLetter } from "./formula";
import { applyFilters, isActive, sortRows, type ColumnDef, type Filter, type Sort } from "./model";
import type { SheetRowRef, Workbook } from "./sheet";

/**
 * Filters and sorting of a free tab (#855). Like a filter in Sheets, they cover the area that holds
 * data: its first row is the header, the rows below it are filtered and sorted, and the rows above
 * and below that area stay where they are. They only change which rows are drawn where: row numbers
 * and every formula keep reading all the rows, so a hidden row still counts in COUNTIF.
 */
export type TabView = { filters: Record<string, Filter>; sorts: Sort[] };

export const EMPTY_TAB_VIEW: TabView = { filters: {}, sorts: [] };

const KEY = (eventId: string, tabId: string) => `scene.sheet.tabview.${eventId}.${tabId}`;

function isFilter(value: unknown): value is Filter {
  if (!value || typeof value !== "object") return false;
  const filter = value as Record<string, unknown>;
  if (filter.kind === "in") return Array.isArray(filter.keys) && filter.keys.every((key) => typeof key === "string");
  if (filter.kind === "text") return typeof filter.query === "string";
  return filter.kind === "range" && typeof filter.min === "string" && typeof filter.max === "string";
}

/** What this browser saved for the tab; anything unreadable counts as no filter. */
export function readTabView(eventId: string, tabId: string): TabView {
  try {
    const text = localStorage.getItem(KEY(eventId, tabId));
    if (!text) return EMPTY_TAB_VIEW;
    const parsed = JSON.parse(text) as { filters?: Record<string, unknown>; sorts?: unknown };
    const filters = Object.fromEntries(Object.entries(parsed.filters ?? {}).filter(([, filter]) => isFilter(filter))) as Record<string, Filter>;
    const sorts = Array.isArray(parsed.sorts)
      ? parsed.sorts.filter(
          (sort): sort is Sort => !!sort && typeof sort.id === "string" && (sort.dir === "asc" || sort.dir === "desc"),
        )
      : [];
    return { filters, sorts };
  } catch {
    return EMPTY_TAB_VIEW;
  }
}

export function writeTabView(eventId: string, tabId: string, view: TabView): void {
  try {
    if (Object.values(view.filters).some(isActive) || view.sorts.length > 0) localStorage.setItem(KEY(eventId, tabId), JSON.stringify(view));
    else localStorage.removeItem(KEY(eventId, tabId));
  } catch {
    // Keep the in-memory choice only.
  }
}

/** Rows `head`..`last` (indexes into the tab's rows): the header row and the rows of data below it. */
export type TabRegion = { head: number; last: number };

/**
 * The block of rows that holds data, as Sheets takes it: from the first row with something in it
 * down to the row before the first blank row. Null for a blank tab.
 */
export function dataRegion(book: Workbook, rows: readonly SheetRowRef[], columns: readonly ColumnDef[]): TabRegion | null {
  const filled = (row: SheetRowRef) => columns.some((column) => book.display(row.key, column.id).trim() !== "");
  const head = rows.findIndex(filled);
  if (head < 0) return null;
  let last = head;
  while (last + 1 < rows.length && filled(rows[last + 1])) last++;
  return { head, last };
}

/**
 * The filter side of the grid reuses the participant sheet's filters, which read a TableRow. A tab
 * row has none, so its key travels in `applicationId`; only the columns below look at it.
 */
const stand = (key: string) => ({ applicationId: key }) as TableRow;
const keyOf = (row: TableRow) => row.applicationId;

export type TabFilterModel = {
  /** Columns as the filter and sort code reads them; the label is the header cell, or the letter. */
  columns: ColumnDef[];
  /** The rows under the header, as the filter code reads them. */
  body: TableRow[];
};

export function tabFilterModel(book: Workbook, rows: readonly SheetRowRef[], columns: readonly ColumnDef[], region: TabRegion | null): TabFilterModel {
  const head = region ? rows[region.head] : null;
  const body = region ? rows.slice(region.head + 1, region.last + 1).map((row) => stand(row.key)) : [];
  const defs = columns.map((column, index): ColumnDef => {
    const letter = columnLetter(index);
    const header = head ? book.display(head.key, column.id).trim() : "";
    const numeric =
      body.length > 0 &&
      body.every((row) => {
        const value = book.value(keyOf(row), column.id);
        return typeof value === "number" || book.display(keyOf(row), column.id).trim() === "";
      }) &&
      body.some((row) => typeof book.value(keyOf(row), column.id) === "number");
    const text = (row: TableRow) => book.display(keyOf(row), column.id);
    return {
      id: column.id,
      label: header ? `${letter} · ${header}` : letter,
      type: numeric ? "number" : "text",
      defaultVisible: true,
      countable: false,
      text,
      buckets: (row) => {
        const shown = text(row).trim();
        return shown ? [shown] : [];
      },
      sortValue: (row) => {
        const value = book.value(keyOf(row), column.id);
        if (typeof value === "number") return value;
        return text(row).trim() || null;
      },
    };
  });
  return { columns: defs, body };
}

/** The rows in the order and with the rows hidden that the tab's filters and sorting ask for. */
export function applyTabView(rows: readonly SheetRowRef[], region: TabRegion | null, model: TabFilterModel, view: TabView): SheetRowRef[] {
  const active = Object.values(view.filters).some(isActive);
  if (!region || (!active && view.sorts.length === 0)) return [...rows];
  const byKey = new Map(rows.map((row) => [row.key, row]));
  const kept = sortRows(applyFilters(model.body, model.columns, view.filters, "", null), model.columns, view.sorts);
  return [...rows.slice(0, region.head + 1), ...kept.map((row) => byKey.get(keyOf(row))!), ...rows.slice(region.last + 1)];
}
