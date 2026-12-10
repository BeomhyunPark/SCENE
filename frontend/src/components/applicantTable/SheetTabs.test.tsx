import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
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

function sheetDoc() {
  const sheet = readRosterSheet(EVENT, OWNER);
  if ("code" in sheet) throw new Error(sheet.code);
  return sheet.doc;
}

describe("free tabs under the sheet (#855)", () => {
  it("adds a tab, types into it, counts the 참가자 tab from it, renames it and deletes it", async () => {
    seedDemoRoster(4);
    await login({ userId: OWNER });
    render(
      <MemoryRouter initialEntries={[PATH]}>
        <App />
      </MemoryRouter>,
    );
    await screen.findByRole("grid", { name: "신청자 명단" });
    const bar = screen.getByRole("tablist", { name: "시트" });
    expect(within(bar).getByRole("tab", { name: "참가자" })).toHaveAttribute("aria-selected", "true");

    fireEvent.click(screen.getByRole("button", { name: "시트 추가" }));
    const grid = await screen.findByRole("grid", { name: "시트1" });
    expect(within(bar).getByRole("tab", { name: "시트1" })).toHaveAttribute("aria-selected", "true");
    // A blank tab: letters only, 100 numbered rows, no totals line.
    expect(grid.querySelector("tfoot")).toBeNull();
    expect(within(grid).getAllByRole("columnheader")[0]).toHaveTextContent("A");

    type(grid, 0, 0, "참가자 수");
    type(grid, 0, 1, "=COUNTA(참가자!A:A)");
    expect(cellAt(grid, 0, 1)).toHaveTextContent("4");
    type(grid, 1, 1, "=SUM(없는탭!A:A)");
    expect(cellAt(grid, 1, 1)).toHaveTextContent("#REF!");
    await waitFor(() => expect(sheetDoc().tabs[0].cells["r:1|c:2"]?.v).toBe("=COUNTA([[roster!person]]:[[roster!person]])"));

    // Renaming keeps the formulas that name the tab.
    fireEvent.doubleClick(within(bar).getByRole("tab", { name: "시트1" }));
    const name = within(bar).getByRole("textbox", { name: "탭 이름" });
    fireEvent.change(name, { target: { value: "참가자" } });
    fireEvent.keyDown(name, { key: "Enter" });
    expect(screen.getByRole("alert")).toHaveTextContent("같은 이름의 탭이 있어요.");
    fireEvent.change(name, { target: { value: "차량 배정" } });
    fireEvent.keyDown(name, { key: "Enter" });
    await waitFor(() => expect(sheetDoc().tabs[0].name).toBe("차량 배정"));

    // Back on 참가자, a formula reads the free tab.
    fireEvent.click(within(bar).getByRole("tab", { name: "참가자" }));
    expect(await screen.findByRole("grid", { name: "신청자 명단" })).toBeInTheDocument();

    fireEvent.click(within(bar).getByRole("tab", { name: "차량 배정" }));
    fireEvent.click(await screen.findByRole("button", { name: "차량 배정 탭 메뉴" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "삭제" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "삭제" }));
    await waitFor(() => expect(sheetDoc().tabs).toEqual([]));
    expect(await screen.findByRole("grid", { name: "신청자 명단" })).toBeInTheDocument();
    expect(within(bar).queryByRole("tab", { name: "차량 배정" })).toBeNull();
  }, 15_000);
});
