import { describe, expect, it } from "vitest";
import type { TableRow } from "../../api/applications";
import { applyOps, EMPTY_DOC, type SheetDoc, type SheetTab } from "../../api/rosterSheet";
import type { ChatProposal } from "../../api/sheetChat";
import type { ColumnDef } from "./model";
import { linkTabs, ROSTER_TAB, tabWorkbook, Workbook, type SheetRowRef } from "./sheet";
import { followColumns, historyOf, madeTabsOf, planOf, previewOf, proposalProblem, tabNameOf, wholeColumns } from "./sheetChat";

/** 참가자: A = 이름, B = 방; four participants and one operator row. */
const text = (key: "name" | "room"): ColumnDef => ({
  id: key,
  label: key === "name" ? "참가자" : "방",
  type: key === "name" ? "person" : "room",
  defaultVisible: true,
  countable: true,
  text: (row) => (row as unknown as Record<string, string>)[key],
  buckets: () => [],
  sortValue: () => null,
});
const people = [
  { name: "가", room: "301호" },
  { name: "나", room: "302호" },
  { name: "다", room: "301호" },
  { name: "라", room: "" },
];
const rows: SheetRowRef[] = [
  ...people.map((person, index) => ({ kind: "participant" as const, key: `p:${index}`, row: { ...person, applicationId: String(index) } as unknown as TableRow, number: index + 1 })),
  { kind: "operator", key: "r:op", id: "op", number: 5 },
];

function sheet(tabs: SheetTab[] = []) {
  const doc: SheetDoc = { ...EMPTY_DOC, rows: [{ id: "op" }], tabs };
  const book = new Workbook(doc, [text("name"), text("room")], ["name", "room"], rows);
  linkTabs([{ id: ROSTER_TAB, name: "참가자", book }, ...tabs.map((tab) => ({ id: tab.id, name: tab.name, book: tabWorkbook(tab).book }))]);
  return book;
}

const tab = (cells: Record<string, string> = {}): SheetTab => ({
  id: "t1",
  name: "참가 요약",
  columns: Array.from({ length: 6 }, (_, i) => ({ id: String(i + 1), label: "", after: null })),
  rows: Array.from({ length: 20 }, (_, i) => ({ id: String(i + 1) })),
  cells: Object.fromEntries(Object.entries(cells).map(([key, v]) => [key, { v }])),
  rules: [],
});

const edit = (patch: Partial<Extract<ChatProposal, { kind: "EDIT_TAB" }>>): ChatProposal => ({
  kind: "EDIT_TAB",
  summary: "",
  tabName: "참가 요약",
  newTabName: "",
  cells: [],
  formats: [],
  rules: [],
  ...patch,
});

describe("ranges over the participants become whole columns (#869)", () => {
  it("in a tab, every range on 참가자 with row numbers", () => {
    const book = sheet();
    const fixed = wholeColumns(
      { kind: "TAB", summary: "", tabName: "요약", formats: [], rules: [], cells: [["=COUNTA(참가자!A1:A4)", '=COUNTIF(참가자!$B$1:$B$7,"301호")+SUM(A1:A3)']] },
      book,
    );
    expect(fixed.kind === "TAB" && fixed.cells[0]).toEqual(["=COUNTA(참가자!A:A)", '=COUNTIF(참가자!$B:$B,"301호")+SUM(A1:A3)']);
  });

  it("in a table under the sheet, a range from row 1 to the last participant, unless the table labels that column", () => {
    const book = sheet();
    const fixed = wholeColumns({ kind: "CELLS", summary: "", cells: [["301호", '=COUNTIF(B1:B4,"301호")'], ["전체", "=COUNTA(A1:A4)"]] }, book);
    expect(fixed.kind === "CELLS" && fixed.cells).toEqual([
      ["301호", '=COUNTIF(B:B,"301호")'],
      ["전체", "=COUNTA(A1:A4)"],
    ]);
    // A range that stops short of the participants is meant as it is.
    const partial = wholeColumns({ kind: "CELLS", summary: "", cells: [["", "=COUNTA(B1:B2)"]] }, book);
    expect(partial.kind === "CELLS" && partial.cells[0][1]).toBe("=COUNTA(B1:B2)");
  });
});

describe("EDIT_TAB (#869)", () => {
  it("rewrites the tab it names, clears what this conversation wrote outside, keeps the rest; one undo", () => {
    const before = tab({ "r:1|c:1": "구분", "r:5|c:1": "옛 줄", "r:9|c:4": "운영자 메모" });
    const book = sheet([before]);
    const proposal = edit({ cells: [["구분", "인원"], ["전체", "=COUNTA(참가자!A:A)"]] });
    expect(proposalProblem(proposal, book)).toBeNull();
    const previous = [["구분"], [""], [""], [""], ["옛 줄"]];
    const plan = planOf(proposal, book, null, [before], previous)!;
    expect(plan.tabId).toBe("t1");
    const doc = applyOps({ ...EMPTY_DOC, tabs: [before] }, plan.forward);
    const after = doc.tabs[0];
    expect(after.cells["r:1|c:2"].v).toBe("인원");
    expect(after.cells["r:2|c:2"].v).toBe("=COUNTA([[roster!name]]:[[roster!name]])");
    expect(after.cells["r:5|c:1"]).toBeUndefined();
    expect(after.cells["r:9|c:4"].v).toBe("운영자 메모");
    // Undo puts every cell back.
    expect(applyOps(doc, plan.backward).tabs[0].cells).toEqual(before.cells);
  });

  it("restyles only, in the sheet's colours, with rules, and renames", () => {
    const before = tab({ "r:1|c:1": "구분", "r:1|c:2": "인원", "r:2|c:2": "0" });
    const book = sheet([before]);
    const proposal = edit({
      newTabName: "요약 보기",
      formats: [
        { range: "A1:B1", bold: true, fill: "#e8f0fe", color: "", align: "center" },
        { range: "A2", bold: false, fill: "#123456", color: "", align: "" },
      ],
      rules: [{ column: "B", op: "eq", value: "0", fill: "", color: "#5f6368", bold: false }],
    });
    expect(tabNameOf(proposal, [before])).toBe("요약 보기");
    const plan = planOf(proposal, book, null, [before])!;
    const doc = applyOps({ ...EMPTY_DOC, tabs: [before] }, plan.forward);
    const after = doc.tabs[0];
    expect(after.name).toBe("요약 보기");
    expect(after.cells["r:1|c:1"]).toEqual({ v: "구분", f: { b: true, fill: "#e8f0fe", align: "center" } });
    expect(after.cells["r:2|c:1"]).toBeUndefined(); // off-palette: nothing to lay
    expect(after.rules).toMatchObject([{ col: "c:2", op: "eq", value: "0", color: "#5f6368" }]);
    const undone = applyOps(doc, plan.backward).tabs[0];
    expect(undone.name).toBe("참가 요약");
    expect(undone.cells).toEqual(before.cells);
    expect(undone.rules).toEqual([]);

    // The preview draws the formats and the rule as the tab will.
    const preview = previewOf(proposal, book, [before]);
    expect(preview[0][0]).toMatchObject({ text: "구분", format: { b: true, fill: "#e8f0fe" } });
    expect(preview[1][1]).toMatchObject({ text: "0", format: { color: "#5f6368" } });
  });

  it("is refused for a tab that is not there or too small", () => {
    const book = sheet([tab()]);
    expect(proposalProblem(edit({ tabName: "없는 탭", cells: [["x"]] }), book)).toContain("없는 탭");
    expect(proposalProblem(edit({ cells: [Array.from({ length: 7 }, () => "x")] }), book)).toContain("6열 20행");
    expect(planOf(edit({ tabName: "없는 탭" }), book, null, [tab()])).toBeNull();
  });
});

describe("a tab preview (#869)", () => {
  it("spills a UNIQUE list and counts beside it on the real data", () => {
    const book = sheet();
    const proposal: ChatProposal = {
      kind: "TAB",
      summary: "",
      tabName: "방별",
      formats: [{ range: "A1:B1", bold: true, fill: "#e8f0fe", color: "", align: "" }],
      rules: [],
      cells: [
        ["방", "인원"],
        ["=UNIQUE(참가자!B:B)", '=IF(A2="","",COUNTIF(참가자!B:B,A2))'],
        ["", '=IF(A3="","",COUNTIF(참가자!B:B,A3))'],
        ["", '=IF(A4="","",COUNTIF(참가자!B:B,A4))'],
      ],
    };
    const preview = previewOf(proposal, book, []);
    expect(preview.map((row) => row.map((cell) => cell.text))).toEqual([
      ["방", "인원"],
      ["301호", "2"],
      ["302호", "1"],
    ]);
    expect(preview[0][0].format).toEqual({ b: true, fill: "#e8f0fe" });
    expect(preview[2][0].formula).toBe(true); // a spilled value reads as a computed one
  });
});

describe("the conversation sent with an ask (#869)", () => {
  it("is the earlier asks and what came back, and the tabs made, by their names now", () => {
    const tabs = [tab()];
    const history = historyOf(
      [
        { message: "요약 탭 추천해줘", state: "applied", tabName: "참가 요약", proposal: { kind: "TAB", summary: "요약 탭이에요.", tabName: "요약", cells: [], formats: [], rules: [] } },
        { message: "실패할 부탁", state: "failed" },
        { message: "자동으로 돼?", state: "ready", proposal: { kind: "ANSWER", summary: "네, 돼요." } },
      ],
      tabs,
    );
    expect(history).toEqual([
      { ask: "요약 탭 추천해줘", kind: "TAB", summary: "요약 탭이에요.", tabName: "참가 요약", applied: true },
      { ask: "자동으로 돼?", kind: "ANSWER", summary: "네, 돼요.", tabName: "", applied: false },
    ]);
    const made = new Map([
      ["t1", { cells: [["구분", "=COUNTA(참가자!A:A)"]], cols: ["room", "name"] }],
      ["gone", { cells: [["x"]], cols: ["name", "room"] }],
    ]);
    // Its formula follows the 방 column, which was A when it was written and is B now.
    expect(madeTabsOf(made, tabs, sheet(tabs))).toEqual([{ name: "참가 요약", cells: [["구분", "=COUNTA(참가자!B:B)"]] }]);
  });
});

describe("a proposal kept while the columns moved (DEC-162)", () => {
  // Asked for when 방 was A, 참가자 B and a column that is gone since C.
  const from = ["room", "name", "gone"];

  it("follows the 참가자 columns in a table, and leaves the table's own cells", () => {
    const moved = followColumns({ kind: "CELLS", summary: "", cells: [["=COUNTIF(A:A,A6)", "=$A$1", "=SUM(C:C)"]] }, from, 5, sheet());
    expect(moved).toMatchObject({ cells: [["=COUNTIF(B:B,A6)", "=$B$1", "=SUM(#REF!)"]] });
  });

  it("follows only 참가자! in a tab, and every reference of a new column", () => {
    expect(followColumns(edit({ cells: [["=COUNTIF(참가자!A:A,A2)"]] }), from, 5, sheet([tab()]))).toMatchObject({ cells: [["=COUNTIF(참가자!B:B,A2)"]] });
    expect(followColumns({ kind: "COLUMN", summary: "", columnLabel: "확인", formula: "=IF(A1=\"\",0,1)" }, from, 5, sheet())).toMatchObject({ formula: "=IF(B1=\"\",0,1)" });
  });
});
