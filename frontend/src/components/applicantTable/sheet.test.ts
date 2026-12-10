import { describe, expect, it } from "vitest";
import { applyOps, EMPTY_DOC, tabNameProblem, type SheetTab } from "../../api/rosterSheet";
import { fillSeries, layoutOf, linkTabs, Workbook, parseClipboard, placeOperatorColumns, ROSTER_TAB, toA1, toStored } from "./sheet";

describe("sheet layout", () => {
  const layout = layoutOf(["person", "c:pay", "status"], ["p:1", "p:2", "r:sum"]);

  it("stores formulas with ids and shows them in the reader's letters", () => {
    const stored = toStored("=SUM(B1:B2)+$C$3+B:B", layout);
    expect(stored).toBe("=SUM([[c:pay@p:1]]:[[c:pay@p:2]])+[[$status@$r:sum]]+[[c:pay]]:[[c:pay]]");
    expect(toA1(stored, layout)).toBe("=SUM(B1:B2)+$C$3+B:B");
    // Another reader shows the columns in another order: the formula follows the columns.
    const moved = layoutOf(["person", "status", "c:pay"], ["p:2", "p:1", "r:sum"]);
    expect(toA1(stored, moved)).toBe("=SUM(C2:C1)+$B$3+C:C");
    // A deleted row reads #REF!.
    expect(toA1(stored, layoutOf(["person", "c:pay", "status"], ["p:1", "r:sum"]))).toContain("#REF!");
    expect(toStored("그냥 글", layout)).toBe("그냥 글");
  });

  it("puts operator columns next to the column they were added after, unless hidden or moved", () => {
    const doc = {
      ...EMPTY_DOC,
      columns: [
        { id: "a", label: "입금", after: "status" },
        { id: "b", label: "차량", after: null },
        { id: "c", label: "메모2", after: "c:a" },
      ],
    };
    expect(placeOperatorColumns(["person", "status", "group"], doc)).toEqual(["person", "status", "c:a", "c:c", "group", "c:b"]);
    // A hidden column stays out; one added next to it goes to the end.
    expect(placeOperatorColumns(["person", "c:b", "status"], doc, ["c:a"])).toEqual(["person", "c:b", "status", "c:c"]);
  });

  it("reads clipboard text from Sheets with quoted cells", () => {
    expect(parseClipboard('a\tb\n"줄\n바꿈"\tc\n')).toEqual([
      ["a", "b"],
      ["줄\n바꿈", "c"],
    ]);
  });

  it("continues number runs and repeats anything else", () => {
    expect(fillSeries(["1", "2"], 3)).toEqual(["3", "4", "5"]);
    expect(fillSeries(["입금"], 2)).toEqual(["입금", "입금"]);
    expect(fillSeries(["a", "b"], 3)).toEqual(["a", "b", "a"]);
    expect(fillSeries(["1일차", "2일차"], 2)).toEqual(["3일차", "4일차"]);
    expect(fillSeries(["10%", "20%"], 2)).toEqual(["30%", "40%"]);
    expect(fillSeries(["1조", "3조"], 1)).toEqual(["5조"]);
    expect(fillSeries(["1일차", "2명"], 2)).toEqual(["1일차", "2명"]);
    expect(fillSeries(["2027-01-05", "2027-01-06"], 1)).toEqual(["2027-01-05"]);
  });
});

describe("workbook", () => {
  const rowsOf = (ids: string[]) => ids.map((id, index) => ({ kind: "operator" as const, key: `r:${id}`, id, number: index + 1 }));

  it("lets a total under its own column skip itself", () => {
    const doc = {
      ...EMPTY_DOC,
      columns: [{ id: "pay", label: "회비", after: null }],
      rows: [{ id: "a" }, { id: "b" }, { id: "c" }],
      cells: {
        "r:a|c:pay": { v: "100" },
        "r:b|c:pay": { v: "50" },
        "r:c|c:pay": { v: "=SUM([[c:pay]]:[[c:pay]])" },
      },
    };
    const book = new Workbook(doc, [], ["c:pay"], rowsOf(["a", "b", "c"]));
    expect(book.display("r:c", "c:pay")).toBe("150");
    expect(book.raw("r:c", "c:pay")).toBe("=SUM(A:A)");
  });

  it("keeps a direct self reference circular", () => {
    const doc = { ...EMPTY_DOC, columns: [{ id: "x", label: "x", after: null }], rows: [{ id: "a" }], cells: { "r:a|c:x": { v: "=[[c:x@r:a]]+1" } } };
    const book = new Workbook(doc, [], ["c:x"], rowsOf(["a"]));
    expect(book.value("r:a", "c:x")).toEqual({ error: "#CIRC!" });
  });
});

describe("free tabs (#855)", () => {
  const rowsOf = (ids: string[]) => ids.map((id, index) => ({ kind: "operator" as const, key: `r:${id}`, id, number: index + 1 }));

  function books(tabCells: SheetTab["cells"], rosterCells = {}) {
    const roster = new Workbook({ ...EMPTY_DOC, columns: [{ id: "pay", label: "회비", after: null }], rows: [{ id: "a" }, { id: "b" }], cells: rosterCells }, [], ["c:pay"], rowsOf(["a", "b"]));
    const tab: SheetTab = { id: "t1", name: "차량 배정", columns: [{ id: "1", label: "", after: null }, { id: "2", label: "", after: null }], rows: [{ id: "1" }, { id: "2" }], cells: tabCells, rules: [] };
    const free = new Workbook(tab, [], ["c:1", "c:2"], rowsOf(["1", "2"]));
    linkTabs([
      { id: ROSTER_TAB, name: "참가자", book: roster },
      { id: tab.id, name: tab.name, book: free },
    ]);
    return { roster, free };
  }

  it("stores a reference to another tab by its id and shows its current name", () => {
    const { roster, free } = books({});
    const stored = toStored("=SUM(참가자!A:A)+'차량 배정'!B2+SUM('차량 배정'!A1:B2)", free.layout);
    expect(stored).toBe("=SUM([[roster!c:pay]]:[[roster!c:pay]])+[[t1!c:2@r:2]]+SUM([[t1!c:1@r:1]]:[[t1!c:2@r:2]])");
    expect(toA1(stored, free.layout)).toBe("=SUM(참가자!A:A)+'차량 배정'!B2+SUM('차량 배정'!A1:B2)");
    expect(toA1(stored, roster.layout)).toBe("=SUM(참가자!A:A)+'차량 배정'!B2+SUM('차량 배정'!A1:B2)");
    // An unknown tab is #REF! as soon as it is typed.
    expect(toStored("=없는탭!A1", free.layout)).toBe("=#REF!");
  });

  it("evaluates across tabs, both ways, and catches a loop between tabs", () => {
    const { roster, free } = books(
      { "r:1|c:1": { v: "=[[roster!c:pay@r:a]]*2" }, "r:2|c:2": { v: "=[[roster!c:pay@r:b]]" } },
      { "r:a|c:pay": { v: "30" }, "r:b|c:pay": { v: "=[[t1!c:2@r:2]]" } },
    );
    expect(free.display("r:1", "c:1")).toBe("60");
    expect(roster.value("r:b", "c:pay")).toEqual({ error: "#CIRC!" });
    expect(free.value("r:2", "c:2")).toEqual({ error: "#CIRC!" });
  });

  it("reads #REF! after the tab is deleted and keeps formulas when it is renamed", () => {
    const { roster } = books({});
    const stored = "=[[t1!c:1@r:1]]";
    linkTabs([{ id: ROSTER_TAB, name: "참가자", book: roster }]);
    expect(toA1(stored, roster.layout)).toBe("=#REF!");
    expect(toA1("=SUM([[t1!c:1]]:[[t1!c:1]])", roster.layout)).toBe("=SUM(#REF!)");
  });

  it("adds, fills, moves and deletes tabs locally as the server does", () => {
    let doc = applyOps(EMPTY_DOC, [
      { op: "addTab", id: "a", name: "차량", columns: 2, rows: 3 },
      { op: "setCell", tab: "a", row: "r:1", col: "c:2", value: "B1" },
      { op: "addColumn", tab: "a", id: "x", label: "", after: "c:1" },
      { op: "addTab", id: "b", name: "예산" },
    ]);
    expect(doc.tabs.map((tab) => tab.name)).toEqual(["차량", "예산"]);
    expect(doc.tabs[0].columns.map((column) => column.id)).toEqual(["1", "x", "2"]);
    expect(doc.tabs[0].cells["r:1|c:2"].v).toBe("B1");
    expect(doc.tabs[1].rows).toHaveLength(100);
    expect(doc.columns).toEqual([]);
    doc = applyOps(doc, [{ op: "moveTab", id: "b", index: 0 }, { op: "renameTab", id: "a", name: "셔틀" }, { op: "deleteTab", id: "b" }]);
    expect(doc.tabs.map((tab) => tab.name)).toEqual(["셔틀"]);
    expect(() => applyOps(doc, [{ op: "addTab", id: "c", name: "참가자" }])).toThrow();
    expect(() => applyOps(doc, [{ op: "setCell", tab: "a", row: "p:1", col: "c:1", value: "x" }])).toThrow();
    expect(EMPTY_DOC.tabs).toEqual([]);
  });

  it("explains a tab name that cannot be used", () => {
    const tabs: SheetTab[] = [{ id: "a", name: "차량", columns: [], rows: [], cells: {}, rules: [] }];
    expect(tabNameProblem("  ", tabs)).toBe("탭 이름을 적어 주세요.");
    expect(tabNameProblem("차량", tabs)).toBe("같은 이름의 탭이 있어요.");
    expect(tabNameProblem("차량", tabs, "a")).toBeNull();
    expect(tabNameProblem("참가자", tabs)).toBe("같은 이름의 탭이 있어요.");
    expect(tabNameProblem("a'b", tabs)).toContain("쓸 수 없어요");
  });
});
