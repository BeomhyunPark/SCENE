import { describe, expect, it } from "vitest";
import type { ApplicationTable } from "../../api/applications";
import { EMPTY_DOC } from "../../api/rosterSheet";
import type { ColumnDef } from "./model";
import { Workbook } from "./sheet";
import { planOf, previewOf, privateColumn, proposalProblem } from "./sheetChat";

const column = (id: string, label: string, type: ColumnDef["type"] = "choice"): ColumnDef => ({
  id,
  label,
  type,
  defaultVisible: true,
  countable: true,
  text: () => "",
  buckets: () => [],
  sortValue: () => null,
});

const columns = [column("person", "참가자", "person"), column("f1", "또래", "text"), column("f2", "셔틀")];
const book = new Workbook(EMPTY_DOC, columns, ["person", "f1", "f2"], [
  { kind: "operator", key: "r:a", id: "a", number: 1 },
  { kind: "operator", key: "r:b", id: "b", number: 2 },
]);
const table = { columns: [] } as unknown as ApplicationTable;

describe("시트 AI 채팅 checks (#856)", () => {
  it("refuses formulas outside formula.ts: syntax, unknown functions and names, missing columns", () => {
    const cells = (formula: string) => ({ kind: "CELLS" as const, summary: "", cells: [["x", formula]] });
    expect(proposalProblem(cells('=COUNTIF(C:C,"탐")'), book)).toBeNull();
    expect(proposalProblem(cells("=SUM(C1:C2"), book)).toContain("문법");
    expect(proposalProblem(cells("=FILTER(C:C)"), book)).toContain("지원하지 않는 함수 FILTER");
    expect(proposalProblem(cells("=참가자수+1"), book)).toContain("모르는 이름");
    expect(proposalProblem(cells("=COUNTA(D:D)"), book)).toContain("없는 열 D");
    expect(proposalProblem({ kind: "CELLS", summary: "", cells: [["a", "b", "c", "d"]] }, book)).toContain("넓어요");
    expect(proposalProblem({ kind: "COLUMN", summary: "", columnLabel: "x", formula: "=IF(C1=1,\"O\"" }, book)).toContain("문법");
  });

  it("previews a table under the sheet, its own cells included", () => {
    const preview = previewOf({ kind: "CELLS", summary: "", cells: [["하나", "=1+1"], ["합", "=B3*10"]] }, book);
    expect(preview.map((row) => row.map((cell) => cell.text))).toEqual([
      ["하나", "2"],
      ["합", "20"],
    ]);
  });

  it("plans new operator rows with formulas stored by id, undone by deleting them", () => {
    const plan = planOf({ kind: "CELLS", summary: "", cells: [["셔틀", '=COUNTIF(C:C,"탐")'], ["", "=B3"]] }, book, "f2")!;
    const rows = plan.forward.filter((op) => op.op === "addRow");
    expect(rows).toHaveLength(2);
    const cells = plan.forward.filter((op) => op.op === "setCell");
    expect(cells.map((op) => (op.op === "setCell" ? op.value : null))).toEqual([
      "셔틀",
      '=COUNTIF([[f2]]:[[f2]],"탐")',
      `=[[f1@r:${rows[0].op === "addRow" ? rows[0].id : ""}]]`,
    ]);
    expect(plan.backward.every((op) => op.op === "deleteRow")).toBe(true);
  });

  it("keeps names, contacts, memos, free text and fieldPrivacy labels private", () => {
    expect(privateColumn(column("person", "참가자", "person"), table)).toBe(true);
    expect(privateColumn(column("x", "운영 메모", "memo"), table)).toBe(true);
    expect(privateColumn(column("x", "기도 제목", "text"), table)).toBe(true);
    expect(privateColumn(column("x", "보호자 연락처", "choice"), table)).toBe(true);
    expect(privateColumn(column("x", "알레르기 있음", "choice"), table)).toBe(true);
    expect(privateColumn(column("x", "여권 만료일", "date"), table)).toBe(true);
    expect(privateColumn(column("x", "가는 편"), table)).toBe(false);
  });
});

describe("a table asked for before the sheet grew (#856)", () => {
  it("moves only the references into its own rows", async () => {
    const { rebase } = await import("./sheetChat");
    const moved = rebase({ kind: "CELLS", summary: "", cells: [["a", "=COUNTIF(C1:C2,1)"], ["합", "=SUM(B3:B3)+C:C"]] }, 2, 5);
    expect(moved.kind === "CELLS" && moved.cells).toEqual([
      ["a", "=COUNTIF(C1:C2,1)"],
      ["합", "=SUM(B6:B6)+C:C"],
    ]);
  });
});

describe("a new tab (#855)", () => {
  it("plans addTab and cells stored with tab ids, its own cells unprefixed; undone by deleting the tab", async () => {
    const { linkTabs, ROSTER_TAB } = await import("./sheet");
    const { planOf, newTabName, rebase: move } = await import("./sheetChat");
    linkTabs([{ id: ROSTER_TAB, name: "참가자", book }]);
    const plan = planOf(
      { kind: "TAB", summary: "", tabName: "차량!배정", cells: [["차량", "=COUNTIF(참가자!C:C,\"탐\")"], ["합", "=B1*2"]], formats: [], rules: [] },
      book,
      null,
      [],
    )!;
    const add = plan.forward[0];
    expect(add).toMatchObject({ op: "addTab", name: "차량배정", columns: 26, rows: 100 });
    const values = plan.forward.slice(1).map((op) => (op.op === "setCell" ? [op.tab, op.row, op.col, op.value] : null));
    expect(values).toEqual([
      [plan.tabId, "r:1", "c:1", "차량"],
      [plan.tabId, "r:1", "c:2", '=COUNTIF([[roster!f2]]:[[roster!f2]],"탐")'],
      [plan.tabId, "r:2", "c:1", "합"],
      [plan.tabId, "r:2", "c:2", "=[[c:2@r:1]]*2"],
    ]);
    expect(plan.backward).toEqual([{ op: "deleteTab", id: plan.tabId }]);
    expect(newTabName("예산", [{ id: "t", name: "예산", columns: [], rows: [], cells: {}, rules: [] }])).toBe("예산 2");
    // A table's references to another tab never move with it.
    const moved = move({ kind: "CELLS", summary: "", cells: [["x", "=SUM(B3:B3)+예산!B3"]] }, 2, 4);
    expect(moved.kind === "CELLS" && moved.cells[0][1]).toBe("=SUM(B5:B5)+예산!B3");
  });
});
