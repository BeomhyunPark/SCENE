import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../../App";
import { login } from "../../api/session";
import { seedDemoRoster } from "../../mocks/fixtures/demoRoster";
import { localEvent, localUsers } from "../../mocks/fixtures/seed";

const EVENT = localEvent.eventId;
const OWNER = localUsers[0].userId;
const PATH = `/events/${EVENT}/participants`;

async function openGrid(path = PATH) {
  seedDemoRoster(6);
  await login({ userId: OWNER });
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
  return screen.findByRole("grid", { name: "신청자 명단" });
}

const cellAt = (grid: HTMLElement, r: number, c: number) => grid.querySelector<HTMLElement>(`[data-r="${r}"][data-c="${c}"]`)!;
const rowOf = (grid: HTMLElement, r: number) => grid.querySelector<HTMLElement>(`tbody tr[data-row="${r}"]`)!;
const gutterOf = (grid: HTMLElement, r: number) => rowOf(grid, r).querySelector<HTMLElement>("th.sheet-gutter")!;
const columnCount = (grid: HTMLElement) => grid.querySelectorAll("thead th[data-col]").length;
const selectedRows = (grid: HTMLElement) =>
  [...grid.querySelectorAll<HTMLElement>("tbody tr[data-row]")]
    .filter((row) => row.querySelectorAll("td.is-selected").length === columnCount(grid))
    .map((row) => Number(row.dataset.row));
const rowHeight = (grid: HTMLElement, r: number) => rowOf(grid, r).style.getPropertyValue("--row-h");

function dragEdge(handle: HTMLElement, from: number, to: number) {
  fireEvent.pointerDown(handle, { clientY: from, button: 0 });
  fireEvent.pointerMove(window, { clientY: to });
  fireEvent.pointerUp(window, { clientY: to });
}

afterEach(() => {
  Reflect.deleteProperty(document, "elementFromPoint");
});

describe("행 번호로 행 전체 선택", () => {
  it("selects the whole clicked row, not a range from the cell that was active before", async () => {
    const grid = await openGrid();
    fireEvent.mouseDown(cellAt(grid, 0, 2));
    fireEvent.mouseUp(cellAt(grid, 0, 2));
    fireEvent.mouseDown(gutterOf(grid, 3));
    expect(selectedRows(grid)).toEqual([3]);
    expect(gutterOf(grid, 3)).toHaveClass("is-selected");
    expect(gutterOf(grid, 0)).not.toHaveClass("is-selected");
  });

  it("extends to a row range with Shift and starts again from a plain click", async () => {
    const grid = await openGrid();
    fireEvent.mouseDown(gutterOf(grid, 1));
    fireEvent.mouseDown(gutterOf(grid, 4), { shiftKey: true });
    expect(selectedRows(grid)).toEqual([1, 2, 3, 4]);
    fireEvent.mouseDown(gutterOf(grid, 2));
    expect(selectedRows(grid)).toEqual([2]);
  });

  it("selects the rows the pointer is dragged over from a row number", async () => {
    const grid = await openGrid();
    Object.defineProperty(document, "elementFromPoint", { configurable: true, value: () => cellAt(grid, 3, 1) });
    fireEvent.mouseDown(gutterOf(grid, 1));
    fireEvent.mouseMove(window, { buttons: 1, clientX: 5, clientY: 5 });
    fireEvent.mouseUp(window);
    expect(selectedRows(grid)).toEqual([1, 2, 3]);
  });
});

describe("행 높이 조절", () => {
  it("drags a row number's lower edge to set the height", async () => {
    const grid = await openGrid();
    dragEdge(gutterOf(grid, 1).querySelector<HTMLElement>(".sheet-row-resize")!, 100, 160);
    await waitFor(() => expect(rowHeight(grid, 1)).toMatch(/^\d+px$/));
    expect(parseInt(rowHeight(grid, 1))).toBe(44 + 60);
    expect(rowOf(grid, 1)).toHaveClass("sheet-row--sized");
    expect(rowHeight(grid, 0)).toBe("");
  });

  it("gives every selected row the same height", async () => {
    const grid = await openGrid();
    fireEvent.mouseDown(gutterOf(grid, 1));
    fireEvent.mouseDown(gutterOf(grid, 3), { shiftKey: true });
    dragEdge(gutterOf(grid, 3).querySelector<HTMLElement>(".sheet-row-resize")!, 100, 130);
    await waitFor(() => expect(rowHeight(grid, 1)).toBe("74px"));
    expect(rowHeight(grid, 2)).toBe("74px");
    expect(rowHeight(grid, 3)).toBe("74px");
    expect(rowHeight(grid, 4)).toBe("");
    // Saving the heights to the address does not drop the selection.
    expect(selectedRows(grid)).toEqual([1, 2, 3]);
  });

  it("fits a row to its content on double click", async () => {
    const grid = await openGrid();
    fireEvent.doubleClick(gutterOf(grid, 2).querySelector<HTMLElement>(".sheet-row-resize")!);
    await waitFor(() => expect(rowOf(grid, 2)).toHaveClass("sheet-row--sized"));
    expect(parseInt(rowHeight(grid, 2))).toBeGreaterThanOrEqual(24);
  });
});

describe("열 너비 자동 맞춤", () => {
  it("fits a column on double click, and every selected column together", async () => {
    const grid = await openGrid();
    const cols = () => [...grid.querySelectorAll<HTMLElement>("colgroup col")].map((col) => col.style.width);
    const before = cols();
    const handles = grid.querySelectorAll<HTMLElement>("thead .roster__resize");
    fireEvent.doubleClick(handles[1]);
    await waitFor(() => expect(cols()[2]).not.toBe(before[2]));
    expect(cols()[1]).toBe(before[1]);

    fireEvent.click(grid.querySelectorAll<HTMLElement>("thead .sheet-head__letter")[1]);
    fireEvent.click(grid.querySelectorAll<HTMLElement>("thead .sheet-head__letter")[3], { shiftKey: true });
    fireEvent.doubleClick(grid.querySelectorAll<HTMLElement>("thead .roster__resize")[2]);
    await waitFor(() => expect(cols()[3]).not.toBe(before[3]));
    expect(cols()[4]).not.toBe(before[4]);
  });
});
