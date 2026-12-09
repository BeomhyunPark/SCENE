import type { SheetGridData } from "./xlsxSheet";

/**
 * The .xlsx bytes of the screen (#846). The library is loaded here, on the first download, so the
 * roster page does not carry it. Every cell is a text cell: a phone number or "=1+2" stays as typed.
 * The header row is bold and frozen; widths come from `buildSheetData`.
 */
export async function buildXlsx(data: SheetGridData): Promise<Blob> {
  const { default: writeExcelFile } = await import("write-excel-file/browser");
  const text = (value: string) => (value === "" ? null : { type: String, value });
  const header = data.header.map((label) => ({ type: String, value: label, fontWeight: "bold" as const }));
  const rows = [header, ...data.rows.map((row) => row.map(text))];
  return writeExcelFile(rows, {
    sheet: "참가현황",
    stickyRowsCount: 1,
    columns: data.widths.map((width) => ({ width })),
  }).toBlob();
}
