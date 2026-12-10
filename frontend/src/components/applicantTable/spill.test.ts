import { describe, expect, it } from "vitest";
import type { TableRow } from "../../api/applications";
import { EMPTY_DOC, type SheetTab } from "../../api/rosterSheet";
import type { ColumnDef } from "./model";
import { linkTabs, ROSTER_TAB, tabWorkbook, toStored, Workbook, type SheetRowRef } from "./sheet";
import { buildSheetData } from "./xlsxSheet";

/**
 * A spilling formula in the sheet (#869): =UNIQUE(참가자!H:H) lays its list down from its cell, the
 * column beside it counts each line, a new value shows without touching the tab, and a cell in the
 * way makes it #SPILL!.
 */
const roomColumn: ColumnDef = {
  id: "room",
  label: "방",
  type: "room",
  defaultVisible: true,
  countable: true,
  text: (row) => (row as unknown as { room: string }).room,
  buckets: () => [],
  sortValue: () => null,
};

function roster(rooms: string[]) {
  const rows: SheetRowRef[] = rooms.map((room, index) => ({
    kind: "participant",
    key: `p:${index}`,
    row: { applicationId: String(index), participantId: String(index), room } as unknown as TableRow,
    number: index + 1,
  }));
  return new Workbook(EMPTY_DOC, [roomColumn], ["room"], rows);
}

function tab(cells: Record<string, string>): SheetTab {
  return {
    id: "t1",
    name: "요약",
    columns: ["1", "2", "3"].map((id) => ({ id, label: "", after: null })),
    rows: Array.from({ length: 8 }, (_, i) => ({ id: String(i + 1) })),
    cells: Object.fromEntries(Object.entries(cells).map(([key, v]) => [key, { v }])),
    rules: [],
  };
}

/** The tab's cells typed in A1 (A2 → "r:2|c:1"), stored with ids against the linked sheet. */
function typed(rooms: string[], a1: Record<string, string>) {
  const book = roster(rooms);
  const blank = tabWorkbook(tab({})).book;
  linkTabs([
    { id: ROSTER_TAB, name: "참가자", book },
    { id: "t1", name: "요약", book: blank },
  ]);
  const cells: Record<string, string> = {};
  for (const [at, text] of Object.entries(a1)) {
    const col = at.charCodeAt(0) - 64;
    cells[`r:${at.slice(1)}|c:${col}`] = toStored(text, blank.layout);
  }
  const free = tabWorkbook(tab(cells)).book;
  linkTabs([
    { id: ROSTER_TAB, name: "참가자", book },
    { id: "t1", name: "요약", book: free },
  ]);
  const show = (at: string) => free.display(`r:${at.slice(1)}`, `c:${at.charCodeAt(0) - 64}`);
  return { book, free, show };
}

const COUNT = (row: number) => `=IF(A${row}="","",COUNTIF(참가자!A:A,A${row}))`;

describe("a spilled UNIQUE list (#869)", () => {
  it("lays the rooms down from its cell and the column beside counts each", () => {
    const cells = { A1: "방", B1: "인원", A2: "=UNIQUE(참가자!A:A)", B2: COUNT(2), B3: COUNT(3), B4: COUNT(4), B5: COUNT(5) };
    const { show, free } = typed(["301호", "302호", "301호", "", "303호"], cells);
    expect(["A2", "A3", "A4", "A5"].map(show)).toEqual(["301호", "302호", "303호", ""]);
    expect(["B2", "B3", "B4", "B5"].map(show)).toEqual(["2", "1", "1", ""]);
    // A spilled cell holds nothing of its own: the editor shows it empty.
    expect(free.raw("r:3", "c:1")).toBe("");
  });

  it("takes in a room added later with no change to the tab", () => {
    const cells = { A2: "=UNIQUE(참가자!A:A)", B2: COUNT(2), B3: COUNT(3), B4: COUNT(4), B5: COUNT(5) };
    const { show } = typed(["301호", "302호", "301호", "", "303호", "304호"], cells);
    expect(show("A5")).toBe("304호");
    expect(show("B5")).toBe("1");
  });

  it("is #SPILL! when a cell in the way holds something, and when the tab is too short", () => {
    expect(typed(["301호", "302호"], { A2: "=UNIQUE(참가자!A:A)", A3: "메모" }).show("A2")).toBe("#SPILL!");
    const many = Array.from({ length: 12 }, (_, i) => `${300 + i}호`);
    expect(typed(many, { A2: "=UNIQUE(참가자!A:A)" }).show("A2")).toBe("#SPILL!");
  });

  it("counts its own lines with COUNTA(UNIQUE(…)) in a cell that does not spill", () => {
    expect(typed(["301호", "302호", "301호"], { C1: "=COUNTA(UNIQUE(참가자!A:A))" }).show("C1")).toBe("2");
  });

  it("does not loop when the list reads its own column", () => {
    const { show } = typed([], { A1: "가", A2: "가", A4: "=UNIQUE(A1:A3)" });
    expect(show("A4")).toBe("가");
  });

  it("goes to the .xlsx with its spilled values, read as the screen shows them", () => {
    const rows: SheetRowRef[] = ["a", "b", "c", "d"].map((id, index) => ({ kind: "operator", key: `r:${id}`, id, number: index + 1 }));
    const doc = {
      ...EMPTY_DOC,
      columns: [{ id: "x", label: "목록", after: null }],
      rows: rows.map((row) => ({ id: row.kind === "operator" ? row.id : "" })),
      cells: { "r:a|c:x": { v: "버스" }, "r:b|c:x": { v: "자차" }, "r:c|c:x": { v: "=UNIQUE([[c:x@r:a]]:[[c:x@r:b]])" } },
    };
    const book = new Workbook(doc, [], ["c:x"], rows);
    const column: ColumnDef = { ...roomColumn, id: "c:x", label: "목록", type: "sheet" };
    const data = buildSheetData({ columns: [column], sorted: [], groupBy: null, operatorRows: rows, book });
    expect(data.rows.map((row) => row[0])).toEqual(["버스", "자차", "버스", "자차"]);
  });
});
