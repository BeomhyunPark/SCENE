import { afterEach, describe, expect, it } from "vitest";
import type { SheetTab } from "../../api/rosterSheet";
import { NONE } from "./model";
import { tabWorkbook } from "./sheet";
import { applyTabView, dataRegion, readTabView, tabFilterModel, writeTabView, type TabView } from "./tabFilter";

// Rows 1-8 of a tab: row 1 is blank, row 2 the header, rows 3-6 data, row 7 blank, row 8 a total below the block.
function tab(): SheetTab {
  const cells: SheetTab["cells"] = {};
  const put = (row: number, col: number, v: string) => (cells[`r:${row}|c:${col}`] = { v });
  put(2, 1, "이름");
  put(2, 2, "차량");
  put(2, 3, "인원");
  [
    ["가", "A", "3"],
    ["나", "B", "1"],
    ["다", "A", "2"],
    ["라", "", "5"],
  ].forEach((row, i) => row.forEach((v, c) => v && put(3 + i, c + 1, v)));
  put(8, 1, "=COUNTIF(B3:B6,\"A\")");
  return {
    id: "t",
    name: "차량",
    columns: ["1", "2", "3"].map((id) => ({ id, label: "", after: null })),
    rows: Array.from({ length: 9 }, (_, i) => ({ id: String(i + 1) })),
    cells,
    rules: [],
  };
}

function setup(view: TabView) {
  const { book, columns, rows } = tabWorkbook(tab());
  const region = dataRegion(book, rows, columns);
  const model = tabFilterModel(book, rows, columns, region);
  const keys = applyTabView(rows, region, model, view).map((row) => row.number);
  return { book, columns, rows, region, model, keys };
}

describe("free tab filters (#855)", () => {
  afterEach(() => localStorage.clear());

  it("finds the data area: header row first, then the rows below it down to the first blank row", () => {
    const { region, model } = setup({ filters: {}, sorts: [] });
    expect(region).toEqual({ head: 1, last: 5 });
    expect(model.body).toHaveLength(4);
    expect(model.columns.map((column) => column.label)).toEqual(["A · 이름", "B · 차량", "C · 인원"]);
    // 인원 holds only numbers (a range filter); 차량 holds words.
    expect(model.columns.map((column) => column.type)).toEqual(["text", "text", "number"]);
  });

  it("hides rows by a value list, a search and a range, leaving the header and the rows around the area", () => {
    expect(setup({ filters: { "c:2": { kind: "in", keys: ["A"] } }, sorts: [] }).keys).toEqual([1, 2, 3, 5, 7, 8, 9]);
    expect(setup({ filters: { "c:2": { kind: "in", keys: [NONE] } }, sorts: [] }).keys).toEqual([1, 2, 6, 7, 8, 9]);
    expect(setup({ filters: { "c:1": { kind: "text", query: "나" } }, sorts: [] }).keys).toEqual([1, 2, 4, 7, 8, 9]);
    expect(setup({ filters: { "c:3": { kind: "range", min: "2", max: "3" } }, sorts: [] }).keys).toEqual([1, 2, 3, 5, 7, 8, 9]);
  });

  it("sorts inside the area only and keeps row numbers", () => {
    expect(setup({ filters: {}, sorts: [{ id: "c:3", dir: "desc" }] }).keys).toEqual([1, 2, 6, 3, 5, 4, 7, 8, 9]);
  });

  it("changes nothing for a blank tab or without conditions", () => {
    const { book, columns, rows } = tabWorkbook({ ...tab(), cells: {} });
    expect(dataRegion(book, rows, columns)).toBeNull();
    expect(applyTabView(rows, null, tabFilterModel(book, rows, columns, null), { filters: { "c:1": { kind: "text", query: "x" } }, sorts: [] })).toEqual(rows);
  });

  it("does not change what formulas read: a hidden row still counts", () => {
    const { book, rows } = setup({ filters: { "c:2": { kind: "in", keys: ["B"] } }, sorts: [] });
    expect(book.display(rows[7].key, "c:1")).toBe("2");
  });

  it("keeps the view per tab in this browser and ignores damaged data", () => {
    const view: TabView = { filters: { "c:2": { kind: "in", keys: ["A"] } }, sorts: [{ id: "c:3", dir: "asc" }] };
    writeTabView("e", "t", view);
    expect(readTabView("e", "t")).toEqual(view);
    expect(readTabView("e", "other")).toEqual({ filters: {}, sorts: [] });
    writeTabView("e", "t", { filters: {}, sorts: [] });
    expect(localStorage.getItem("scene.sheet.tabview.e.t")).toBeNull();
    localStorage.setItem("scene.sheet.tabview.e.t", '{"filters":{"c:1":{"kind":"x"},"c:2":{"kind":"text","query":"a"}},"sorts":[{"id":1}]}');
    expect(readTabView("e", "t")).toEqual({ filters: { "c:2": { kind: "text", query: "a" } }, sorts: [] });
    localStorage.setItem("scene.sheet.tabview.e.t", "not json");
    expect(readTabView("e", "t")).toEqual({ filters: {}, sorts: [] });
  });
});
