import { describe, expect, it } from "vitest";
import type { TableRow } from "../../api/applications";
import type { ColumnDef } from "./model";
import { OPERATOR_COLUMN, PARTICIPANT_ROW } from "../../api/rosterSheet";
import type { SheetRowRef } from "./sheet";
import { buildSheetData, widthOf } from "./xlsxSheet";

const row = (id: string): TableRow => ({ applicationId: id, participantId: `p-${id}` }) as TableRow;
const column = (id: string, label: string, text: (row: TableRow) => string): ColumnDef => ({
  id,
  label,
  type: "text",
  defaultVisible: true,
  countable: true,
  text,
  buckets: (r) => [text(r)],
  sortValue: (r) => text(r),
});
const book = { display: (key: string, colId: string) => `${key}|${colId}` };

describe("buildSheetData", () => {
  const name = column("person", "참가자", (r) => `이름${r.applicationId}`);
  const cell = column("cell", "셀", (r) => (r.applicationId === "1" ? "A셀" : "B셀"));

  it("follows the shown columns and the sorted rows, header first", () => {
    const data = buildSheetData({ columns: [cell, name], sorted: [row("2"), row("1")], groupBy: null, operatorRows: [], book });
    expect(data.header).toEqual(["셀", "참가자"]);
    expect(data.rows).toEqual([
      ["B셀", "이름2"],
      ["A셀", "이름1"],
    ]);
    expect(data.widths).toHaveLength(2);
  });

  it("leaves out columns that are not passed, like 연락처 without contactVisible", () => {
    const data = buildSheetData({ columns: [name], sorted: [row("1")], groupBy: null, operatorRows: [], book });
    expect(data.header).toEqual(["참가자"]);
  });

  it("groups like the screen and reads operator columns and rows from the workbook", () => {
    const sheetColumn = column(`${OPERATOR_COLUMN}x`, "메모열", () => "무시");
    const operatorRow: SheetRowRef = { kind: "operator", key: "o:1", id: "1", number: 3 };
    const data = buildSheetData({
      columns: [name, sheetColumn],
      sorted: [row("2"), row("1")],
      groupBy: cell,
      operatorRows: [operatorRow],
      book,
    });
    expect(data.rows.map((r) => r[0])).toEqual(["이름1", "이름2", "o:1|person"]);
    expect(data.rows[0][1]).toBe(`${PARTICIPANT_ROW}p-1|${OPERATOR_COLUMN}x`);
  });
});

describe("widthOf", () => {
  it("counts Korean as two, clamps, and reads only the first line", () => {
    expect(widthOf("셀", ["가나다라"])).toBe(10);
    expect(widthOf("a", ["b"])).toBe(8);
    expect(widthOf("x", ["가".repeat(100)])).toBe(48);
    expect(widthOf("x", ["ab\n" + "가".repeat(100)])).toBe(8);
  });
});
