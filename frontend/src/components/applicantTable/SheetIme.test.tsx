import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../../App";
import { login } from "../../api/session";
import { seedDemoRoster } from "../../mocks/fixtures/demoRoster";
import { localEvent, localUsers } from "../../mocks/fixtures/seed";

const EVENT = localEvent.eventId;
const OWNER = localUsers[0].userId;
const PATH = `/events/${EVENT}/participants`;

/** Stops the clock `justNow` reads: a browser repeats the key within 150 ms, which a busy runner does not manage. */
function repeatRightAway() {
  vi.spyOn(performance, "now").mockReturnValue(performance.now());
}

afterEach(() => {
  vi.restoreAllMocks();
});

function cellAt(grid: HTMLElement, r: number, c: number): HTMLElement {
  return grid.querySelector<HTMLElement>(`[data-r="${r}"][data-c="${c}"]`)!;
}

/** The focused field of the selected cell: where keys and IME compositions land. */
function field(): HTMLTextAreaElement {
  const el = document.activeElement;
  if (!(el instanceof HTMLTextAreaElement)) throw new Error("no field has the focus");
  return el;
}

function editor(grid: HTMLElement) {
  return within(grid).queryByRole("textbox", { name: /수정하기$/ });
}

/** A free operator column (every cell typed into), its index, and the sheet. */
async function sheetWithColumn() {
  seedDemoRoster(5);
  await login({ userId: OWNER });
  render(
    <MemoryRouter initialEntries={[PATH]}>
      <App />
    </MemoryRouter>,
  );
  const grid = await screen.findByRole("grid", { name: "신청자 명단" });
  fireEvent.click(screen.getByRole("button", { name: "+ 열" }));
  let c = -1;
  await waitFor(() => {
    c = within(grid)
      .getAllByRole("columnheader")
      .map((cell) => cell.querySelector(".roster__label")?.textContent ?? "")
      .indexOf("새 열");
    expect(c).toBeGreaterThan(0);
  });
  return { grid, c };
}

function select(grid: HTMLElement, r: number, c: number) {
  const cell = cellAt(grid, r, c);
  fireEvent.mouseDown(cell);
  cell.focus();
  expect(cell).toContainElement(field());
}

/** A Hangul syllable as an IME composes it: 229 key presses, then the composition events. */
function compose(el: HTMLTextAreaElement, steps: string[]) {
  fireEvent.keyDown(el, { key: "Process", code: "KeyG", keyCode: 229 });
  fireEvent.compositionStart(el);
  for (const step of steps) {
    fireEvent.compositionUpdate(el, { data: step });
    fireEvent.change(el, { target: { value: step } });
  }
}

describe("참가 현황: typing Hangul and arrows (IME)", () => {
  it("keeps the first composed syllable when Hangul is typed into a selected cell", async () => {
    const { grid, c } = await sheetWithColumn();
    select(grid, 0, c);
    const catcher = field();

    repeatRightAway();
    compose(catcher, ["ㅎ", "하", "한"]);
    // The same element became the editor, so the composition was never interrupted.
    expect(editor(grid)).toBe(catcher);
    expect(catcher).toHaveValue("한");

    // Enter while the syllable is composed belongs to the IME; committed, it commits the cell once.
    fireEvent.keyDown(catcher, { key: "Enter", code: "Enter", keyCode: 229, isComposing: true });
    expect(editor(grid)).toBe(catcher);
    fireEvent.compositionEnd(catcher, { data: "한" });
    await waitFor(() => expect(editor(grid)).not.toBeInTheDocument());
    expect(cellAt(grid, 0, c)).toHaveTextContent("한");
    await waitFor(() => expect(cellAt(grid, 1, c)).toContainElement(field()));

    // Some browsers send the Enter again, plainly, right after: it must not open the next cell.
    fireEvent.keyDown(field(), { key: "Enter", code: "Enter" });
    expect(editor(grid)).not.toBeInTheDocument();
    expect(cellAt(grid, 1, c)).toContainElement(field());
  });

  it("commits once when the plain Enter arrives before the composition's replay", async () => {
    const { grid, c } = await sheetWithColumn();
    select(grid, 0, c);
    const el = field();
    compose(el, ["가"]);
    fireEvent.keyDown(el, { key: "Enter", code: "Enter", keyCode: 229, isComposing: true });
    fireEvent.compositionEnd(el, { data: "가" });
    fireEvent.keyDown(el, { key: "Enter", code: "Enter" });
    expect(cellAt(grid, 0, c)).toHaveTextContent("가");
    await waitFor(() => expect(cellAt(grid, 1, c)).toContainElement(field()));
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(cellAt(grid, 1, c)).toContainElement(field());
  });

  it("commits and moves with an arrow pressed while the syllable is still composed", async () => {
    const { grid, c } = await sheetWithColumn();
    select(grid, 1, c);
    const el = field();
    repeatRightAway();
    compose(el, ["ㄴ", "나"]);
    fireEvent.keyDown(el, { key: "Process", code: "ArrowLeft", keyCode: 229, isComposing: true });
    fireEvent.compositionEnd(el, { data: "나" });
    await waitFor(() => expect(cellAt(grid, 1, c)).toHaveTextContent("나"));
    await waitFor(() => expect(cellAt(grid, 1, c - 1)).toContainElement(field()));
    fireEvent.keyDown(field(), { key: "ArrowLeft", code: "ArrowLeft" });
    expect(cellAt(grid, 1, c - 1)).toContainElement(field());
  });

  it("types Latin letters and digits straight in, and arrows commit and move", async () => {
    const { grid, c } = await sheetWithColumn();
    select(grid, 2, c);
    fireEvent.keyDown(field(), { key: "7" });
    const el = editor(grid)!;
    expect(el).toHaveValue("7");
    fireEvent.change(el, { target: { value: "7a" } });
    fireEvent.keyDown(el, { key: "ArrowUp" });
    expect(editor(grid)).not.toBeInTheDocument();
    expect(cellAt(grid, 2, c)).toHaveTextContent("7a");
    await waitFor(() => expect(cellAt(grid, 1, c)).toContainElement(field()));
  });

  it("keeps the arrows inside the text when the edit was opened with Enter, F2 or a formula", async () => {
    const { grid, c } = await sheetWithColumn();
    select(grid, 0, c);
    fireEvent.keyDown(field(), { key: "F2" });
    fireEvent.keyDown(editor(grid)!, { key: "ArrowLeft" });
    expect(editor(grid)).toBeInTheDocument();
    fireEvent.keyDown(editor(grid)!, { key: "Escape" });
    await waitFor(() => expect(editor(grid)).not.toBeInTheDocument());

    fireEvent.keyDown(field(), { key: "=" });
    fireEvent.change(editor(grid)!, { target: { value: "=A" } });
    fireEvent.keyDown(editor(grid)!, { key: "ArrowDown" });
    expect(editor(grid)).toHaveValue("=A");
  });
});
