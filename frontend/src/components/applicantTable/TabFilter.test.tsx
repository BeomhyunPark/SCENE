import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../../App";
import { login } from "../../api/session";
import { seedDemoRoster } from "../../mocks/fixtures/demoRoster";
import { localEvent, localUsers } from "../../mocks/fixtures/seed";
import { readRosterSheet } from "../../mocks/rosterSheetStore";

const EVENT = localEvent.eventId;
const OWNER = localUsers[0].userId;
const PATH = `/events/${EVENT}/participants`;

function cellAt(grid: HTMLElement, r: number, c: number): HTMLElement {
  return grid.querySelector<HTMLElement>(`[data-r="${r}"][data-c="${c}"]`)!;
}

function type(grid: HTMLElement, r: number, c: number, text: string) {
  const cell = cellAt(grid, r, c);
  fireEvent.mouseDown(cell);
  fireEvent.keyDown(cell, { key: "Enter" });
  const editor = within(grid).getByRole("textbox");
  fireEvent.change(editor, { target: { value: text } });
  fireEvent.keyDown(editor, { key: "Enter" });
}

function shown(grid: HTMLElement, c: number): string[] {
  return [...grid.querySelectorAll<HTMLElement>(`[data-c="${c}"]`)].map((cell) => cell.textContent ?? "");
}

describe("filters on a free tab (#855)", () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it("filters and sorts the data area, keeps it after a reload, and still counts hidden rows", async () => {
    seedDemoRoster(2);
    await login({ userId: OWNER });
    const view = () => (
      <MemoryRouter initialEntries={[PATH]}>
        <App />
      </MemoryRouter>
    );
    render(view());
    await screen.findByRole("grid", { name: "신청자 명단" });
    fireEvent.click(screen.getByRole("button", { name: "시트 추가" }));
    let grid = await screen.findByRole("grid", { name: "시트1" });

    [
      ["차량", "인원"],
      ["A", "3"],
      ["B", "1"],
      ["A", "2"],
    ].forEach((row, r) => row.forEach((text, c) => type(grid, r, c, text)));
    type(grid, 5, 0, '=COUNTIF(A2:A4,"A")');
    expect(cellAt(grid, 5, 0)).toHaveTextContent("2");

    // 차량 column: keep only A. The B row is hidden, the row numbers stay, the count is unchanged.
    fireEvent.click(within(grid).getByRole("button", { name: "A열 메뉴" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "필터" }));
    const panel = await screen.findByRole("group", { name: "필터" });
    fireEvent.click(within(panel).getByRole("checkbox", { name: /^A/ }));
    await waitFor(() => expect(shown(grid, 0)).not.toContain("B"));
    expect(shown(grid, 0).slice(0, 5)).toEqual(["차량", "A", "A", "", "2"]);
    expect(screen.getByText("필터로 1행을 숨겼어요")).toBeInTheDocument();
    expect(within(grid).getByRole("img", { name: "필터 걸림" })).toBeInTheDocument();
    expect(cellAt(grid, 4, 0)).toHaveTextContent("2");

    // A reload (a fresh render) brings the filter back, once the cells have reached the server.
    // The cells are saved one request at a time and every answer redraws the whole sheet, so when the typing
    // ends about seven saves are still queued: ~0.8 s on a quiet machine, past the default 1 s on a busy CI runner.
    await waitFor(
      () => {
        const sheet = readRosterSheet(EVENT, OWNER);
        if ("code" in sheet) throw new Error(sheet.code);
        expect(sheet.doc.tabs[0].cells["r:6|c:1"]?.v).toContain("COUNTIF");
      },
      { timeout: 10_000 },
    );
    cleanup();
    render(view());
    await screen.findByRole("grid", { name: "신청자 명단" });
    fireEvent.click(await screen.findByRole("tab", { name: "시트1" }));
    grid = await screen.findByRole("grid", { name: "시트1" });
    expect(shown(grid, 0)).not.toContain("B");

    // Clearing the filter shows every row again; sorting orders the rows under the header.
    fireEvent.click(screen.getByRole("button", { name: "필터 모두 해제" }));
    await waitFor(() => expect(shown(grid, 0)).toContain("B"));
    fireEvent.click(within(grid).getByRole("button", { name: "B열 메뉴" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "내림차순 정렬 (하→가)" }));
    await waitFor(() => expect(shown(grid, 1).slice(0, 4)).toEqual(["인원", "3", "2", "1"]));
    expect(within(grid).getByLabelText("내림차순")).toBeInTheDocument();
  }, 30_000);
});
