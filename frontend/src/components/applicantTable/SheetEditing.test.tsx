import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { columnLetter } from "./formula";
import { App } from "../../App";
import { login } from "../../api/session";
import { seedDemoRoster } from "../../mocks/fixtures/demoRoster";
import { localEvent, localUsers } from "../../mocks/fixtures/seed";
import { readRosterSheet } from "../../mocks/rosterSheetStore";
import { tableApplications } from "../../mocks/participantStore";
import { grantPermissions } from "../../mocks/taskStore";

const EVENT = localEvent.eventId;
const OWNER = localUsers[0].userId;
const PATH = `/events/${EVENT}/participants`;

function openApp(path = PATH) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

function cellAt(grid: HTMLElement, r: number, c: number): HTMLElement {
  return grid.querySelector<HTMLElement>(`[data-r="${r}"][data-c="${c}"]`)!;
}

function headers(grid: HTMLElement): string[] {
  return within(grid)
    .getAllByRole("columnheader")
    .map((cell) => cell.querySelector(".roster__label")?.textContent ?? "");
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

describe("참가 현황 as a spreadsheet (#509)", () => {
  it("adds an operator column, types into it, and counts it from an operator row with a formula", async () => {
    seedDemoRoster(5);
    await login({ userId: OWNER });
    openApp();
    const grid = await screen.findByRole("grid", { name: "신청자 명단" });

    fireEvent.click(screen.getByRole("button", { name: "+ 열" }));
    await waitFor(() => expect(headers(grid)).toContain("새 열"));
    const c = headers(grid).indexOf("새 열");
    type(grid, 0, c, "입금");
    type(grid, 2, c, "입금");
    expect(cellAt(grid, 0, c)).toHaveTextContent("입금");
    await waitFor(() => expect(Object.values(sheetDoc().cells).filter((cell) => cell.v === "입금")).toHaveLength(2));

    fireEvent.click(screen.getByRole("button", { name: "+ 행" }));
    await waitFor(() => expect(grid.querySelector(".sheet-row--operator")).not.toBeNull());
    const letter = columnLetter(c);
    type(grid, 5, c, `=COUNTIF(${letter}:${letter},"입금")&"명"`);
    expect(cellAt(grid, 5, c)).toHaveTextContent("2명");
    // The operator row is numbered after the five participants.
    expect(grid.querySelector(".sheet-row--operator th")).toHaveTextContent("6");
    await waitFor(() => expect(Object.values(sheetDoc().cells).some((cell) => cell.v?.startsWith("=COUNTIF([["))).toBe(true));
  });

  it("edits a participant's answer in place as an operator revision, and undoes it", async () => {
    const { fields } = seedDemoRoster(3);
    const age = fields.find((field) => field.label === "나이")!;
    await login({ userId: OWNER });
    openApp(`${PATH}?cols=${age.fieldId}`);
    const grid = await screen.findByRole("grid", { name: "신청자 명단" });
    const c = headers(grid).indexOf("나이");
    const person = tableApplications(EVENT)[0];

    type(grid, 0, c, "33");
    await waitFor(() => expect(tableApplications(EVENT)[0].answers[age.fieldId]).toEqual({ number: 33 }));
    expect(tableApplications(EVENT)[0].revision).toBe(person.revision + 1);
    await waitFor(() => expect(cellAt(grid, 0, c)).toHaveTextContent("33 세"));

    fireEvent.keyDown(cellAt(grid, 1, c), { key: "z", ctrlKey: true });
    await waitFor(() => expect(tableApplications(EVENT)[0].answers[age.fieldId]).toEqual(person.answers[age.fieldId]));
  });

  it("refuses a choice that is not an option and offers the options while typing", async () => {
    const { fields } = seedDemoRoster(2);
    const size = fields.find((field) => field.label === "티셔츠 크기")!;
    await login({ userId: OWNER });
    openApp(`${PATH}?cols=${size.fieldId}`);
    const grid = await screen.findByRole("grid", { name: "신청자 명단" });
    const c = headers(grid).indexOf("티셔츠 크기");

    fireEvent.mouseDown(cellAt(grid, 0, c));
    fireEvent.keyDown(cellAt(grid, 0, c), { key: "Enter" });
    expect(within(grid).getByRole("listbox", { name: "보기" })).toHaveTextContent("SMLXL");
    fireEvent.change(within(grid).getByRole("textbox"), { target: { value: "XXL" } });
    fireEvent.keyDown(within(grid).getByRole("textbox"), { key: "Enter" });
    expect(await screen.findByText(/보기 중에서 골라 주세요/)).toBeInTheDocument();
  });

  it("leaves 조건부 서식, 서식 지우기, 틀 고정 and 행 추가 to the toolbar, and the toolbar still does them (DEC-091 Follow-up)", async () => {
    seedDemoRoster(3);
    await login({ userId: OWNER });
    openApp();
    const grid = await screen.findByRole("grid", { name: "신청자 명단" });

    // Column menu: no 조건부 서식 and no 고정.
    fireEvent.click(within(grid).getByRole("button", { name: "현재 상태 열 메뉴" }));
    let menu = screen.getByRole("menu", { name: "칸 메뉴" });
    expect(within(menu).queryByRole("menuitem", { name: "조건부 서식" })).not.toBeInTheDocument();
    expect(within(menu).queryByRole("menuitem", { name: /고정/ })).not.toBeInTheDocument();
    fireEvent.keyDown(menu, { key: "Escape" });
    // Cell menu: no 서식 지우기, no 운영 줄 추가, no 고정; 신청 상세 보기 stays.
    fireEvent.contextMenu(cellAt(grid, 0, 0));
    menu = screen.getByRole("menu", { name: "칸 메뉴" });
    expect(within(menu).queryByRole("menuitem", { name: "서식 지우기" })).not.toBeInTheDocument();
    expect(within(menu).queryByRole("menuitem", { name: /운영 줄 추가/ })).not.toBeInTheDocument();
    expect(within(menu).queryByRole("menuitem", { name: /고정/ })).not.toBeInTheDocument();
    expect(within(menu).getByRole("menuitem", { name: "신청 상세 보기" })).toBeInTheDocument();
    fireEvent.keyDown(menu, { key: "Escape" });
    // No row-count box under the sheet.
    expect(screen.queryByLabelText("더할 행 수")).not.toBeInTheDocument();

    // The toolbar: 굵게, then 서식 지우기.
    const key = `p:${tableApplications(EVENT)[0].participantId}|person`;
    fireEvent.mouseDown(cellAt(grid, 0, 0));
    fireEvent.click(screen.getByRole("button", { name: "굵게 (Ctrl+B)" }));
    await waitFor(() => expect(sheetDoc().cells[key]?.f?.b).toBe(true));
    fireEvent.click(screen.getByRole("button", { name: "서식 지우기" }));
    await waitFor(() => expect(sheetDoc().cells[key]?.f?.b).toBeFalsy());
    // 틀 고정 from the toolbar.
    fireEvent.click(screen.getByRole("button", { name: "틀 고정" }));
    fireEvent.click(within(screen.getByRole("menu", { name: "틀 고정" })).getByRole("menuitem", { name: "열 2개" }));
    expect(within(grid).getAllByRole("columnheader")[1]).toHaveClass("roster__sticky");
    // 조건부 서식 from the toolbar.
    fireEvent.click(screen.getByRole("button", { name: "조건부 서식" }));
    expect(screen.getByRole("group", { name: "조건부 서식" })).toBeInTheDocument();
    // + 행 adds one operator row.
    fireEvent.click(screen.getByRole("button", { name: "+ 행" }));
    await waitFor(() => expect(sheetDoc().rows).toHaveLength(1));
  });

  it("keeps cells read-only for an operator who cannot change participants", async () => {
    seedDemoRoster(3);
    // #1033: a read-only reader is STAFF with PARTICIPANT_READ; default STAFF cannot open the table.
    grantPermissions(EVENT, localUsers[2].userId, ["PARTICIPANT_READ"]);
    await login({ userId: localUsers[2].userId });
    openApp();
    const grid = await screen.findByRole("grid", { name: "신청자 명단" });
    expect(screen.queryByRole("button", { name: "+ 열" })).not.toBeInTheDocument();
    // #701: the format tools are dimmed like the cell menu; 조건부 서식 stays open to read the rules.
    for (const name of ["굵게 (Ctrl+B)", "기울임 (Ctrl+I)", "밑줄 (Ctrl+U)", "취소선", "글자 색", "채우기 색", "왼쪽 맞춤", "가운데 맞춤", "오른쪽 맞춤", "서식 지우기"]) {
      expect(screen.getByRole("button", { name })).toBeDisabled();
    }
    expect(screen.getByRole("button", { name: "조건부 서식" })).toBeEnabled();
    fireEvent.mouseDown(cellAt(grid, 0, 0));
    fireEvent.keyDown(cellAt(grid, 0, 0), { key: "가" });
    expect(within(grid).queryByRole("textbox", { name: /수정하기$/ })).not.toBeInTheDocument();
    expect(await screen.findByText("운영 정보를 고칠 권한이 없어요.")).toBeInTheDocument();
  });

  it("does nothing for a format shortcut when the operator cannot change participants (#761)", async () => {
    seedDemoRoster(3);
    // #1033: a read-only reader is STAFF with PARTICIPANT_READ; default STAFF cannot open the table.
    grantPermissions(EVENT, localUsers[2].userId, ["PARTICIPANT_READ"]);
    await login({ userId: localUsers[2].userId });
    openApp();
    const grid = await screen.findByRole("grid", { name: "신청자 명단" });
    fireEvent.mouseDown(cellAt(grid, 0, 0));
    for (const key of ["b", "i", "u"]) fireEvent.keyDown(cellAt(grid, 0, 0), { key, ctrlKey: true });
    // Like the dimmed buttons: no notice, no stored format.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByText("서식을 바꿀 권한이 없어요.")).not.toBeInTheDocument();
    expect(Object.values(sheetDoc().cells).some((cell) => cell.f)).toBe(false);
  });

  it("formats a selected range and stores it for the other operators", async () => {
    seedDemoRoster(3);
    await login({ userId: OWNER });
    openApp();
    const grid = await screen.findByRole("grid", { name: "신청자 명단" });
    fireEvent.mouseDown(cellAt(grid, 0, 1));
    fireEvent.mouseDown(cellAt(grid, 1, 1), { shiftKey: true });
    fireEvent.click(screen.getByRole("button", { name: "굵게 (Ctrl+B)" }));
    await waitFor(() => expect(Object.values(sheetDoc().cells).filter((cell) => cell.f?.b)).toHaveLength(2));
    expect(cellAt(grid, 1, 1)).toHaveStyle({ fontWeight: "700" });
  });

  it("drags out a range of cells, borders it, and copies it as tab-separated rows (#843)", async () => {
    seedDemoRoster(3);
    await login({ userId: OWNER });
    openApp();
    const grid = await screen.findByRole("grid", { name: "신청자 명단" });
    if (!navigator.clipboard) Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: vi.fn() } });
    const write = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
    const under = cellAt(grid, 2, 1);
    const fromPoint = vi.fn(() => under);
    Object.defineProperty(document, "elementFromPoint", { configurable: true, value: fromPoint });

    fireEvent.mouseDown(cellAt(grid, 0, 0));
    fireEvent.mouseMove(window, { buttons: 1, clientX: 10, clientY: 10 });
    fireEvent.mouseUp(window);
    // The focus stays in the sheet, on the cell the drag ended on, so Ctrl+C reaches it.
    expect(cellAt(grid, 2, 1)).toContainElement(document.activeElement as HTMLElement);

    for (let r = 0; r <= 2; r++) for (let c = 0; c <= 1; c++) expect(cellAt(grid, r, c)).toHaveClass("is-selected");
    expect(cellAt(grid, 0, 2)).not.toHaveClass("is-selected");
    expect(cellAt(grid, 0, 0)).toHaveClass("sel-top", "sel-left");
    expect(cellAt(grid, 2, 1)).toHaveClass("sel-bottom", "sel-right");
    expect(cellAt(grid, 1, 0)).not.toHaveClass("sel-top");

    // Moving the mouse with the button up afterwards does not change the range.
    fromPoint.mockReturnValue(cellAt(grid, 0, 2));
    fireEvent.mouseMove(window, { buttons: 0 });
    expect(cellAt(grid, 0, 2)).not.toHaveClass("is-selected");

    fireEvent.keyDown(document.activeElement!, { key: "c", ctrlKey: true });
    await waitFor(() => expect(write).toHaveBeenCalled());
    expect(await screen.findByText("3행 2열을 복사했어요.")).toBeInTheDocument();
    const text = write.mock.calls[0][0] as string;
    expect(text.split("\n")).toHaveLength(3);
    expect(text.split("\n").every((line) => line.split("\t").length === 2)).toBe(true);
  });

  it("closes the brackets a formula was saved with left open", async () => {
    seedDemoRoster(3);
    await login({ userId: OWNER });
    openApp();
    await screen.findByRole("grid", { name: "신청자 명단" });
    fireEvent.click(screen.getByRole("button", { name: "시트 추가" }));
    const grid = await screen.findByRole("grid", { name: "시트1" });
    type(grid, 0, 0, "2");
    type(grid, 1, 0, "3");
    type(grid, 2, 0, "=SUM(A1:A2");
    await waitFor(() => expect(cellAt(grid, 2, 0)).toHaveTextContent("5"));
    fireEvent.mouseDown(cellAt(grid, 2, 0));
    expect(screen.getByRole("textbox", { name: "수식 입력줄" })).toHaveValue("=SUM(A1:A2)");
  });

  it("moves the reference a click put into a formula instead of adding more, and marks the references (#946)", async () => {
    seedDemoRoster(3);
    await login({ userId: OWNER });
    openApp();
    await screen.findByRole("grid", { name: "신청자 명단" });
    fireEvent.click(screen.getByRole("button", { name: "시트 추가" }));
    const grid = await screen.findByRole("grid", { name: "시트1" });
    const editor = () => within(grid).getByRole("textbox") as HTMLTextAreaElement;

    fireEvent.mouseDown(cellAt(grid, 0, 0));
    fireEvent.keyDown(cellAt(grid, 0, 0), { key: "=" });
    expect(editor()).toHaveValue("=");
    // Clicking around moves the one reference.
    for (const [r, c] of [[1, 1], [2, 2], [8, 5]]) fireEvent.mouseDown(cellAt(grid, r, c));
    expect(editor()).toHaveValue("=F9");
    // Shift+click stretches it to a range, a column letter puts in the column.
    fireEvent.mouseDown(cellAt(grid, 11, 3), { shiftKey: true });
    expect(editor()).toHaveValue("=D9:F12");
    expect(cellAt(grid, 8, 3).querySelector(".sheet-ref")).toHaveClass("is-pointing", "sheet-ref--t", "sheet-ref--l");
    expect(cellAt(grid, 11, 5).querySelector(".sheet-ref")).toHaveClass("sheet-ref--b", "sheet-ref--r");
    expect(cellAt(grid, 12, 3).querySelector(".sheet-ref")).toBeNull();
    fireEvent.mouseDown(within(grid).getByRole("button", { name: "G열 선택" }));
    fireEvent.mouseUp(window);
    expect(editor()).toHaveValue("=G:G");

    // After typing an operator the next click adds a reference; the earlier one stays, solid.
    fireEvent.change(editor(), { target: { value: "=G:G+" } });
    fireEvent.mouseDown(cellAt(grid, 0, 2));
    expect(editor()).toHaveValue("=G:G+C1");
    expect(cellAt(grid, 4, 6).querySelector(".sheet-ref")).not.toHaveClass("is-pointing");
    expect(cellAt(grid, 0, 2).querySelector(".sheet-ref")).toHaveClass("is-pointing");
    // The text shows each reference in its colour.
    const colored = [...grid.querySelectorAll<HTMLElement>(".sheet-colors span")];
    expect(colored.map((span) => span.textContent)).toEqual(["G:G", "C1"]);
    expect(colored[0].style.color).not.toBe(colored[1].style.color);

    // After a typed value a click leaves the formula, as in Sheets.
    fireEvent.change(editor(), { target: { value: "=G:G+C1*2" } });
    fireEvent.mouseDown(cellAt(grid, 5, 5));
    expect(within(grid).queryByRole("textbox", { name: /수정하기$/ })).toBeNull();
    await waitFor(() => expect(sheetDoc().tabs[0].cells["r:1|c:1"]?.v).toBe("=[[c:7]]:[[c:7]]+[[c:3@r:1]]*2"));
    expect(grid.querySelector(".sheet-ref")).toBeNull();
  });

  it("points at another tab's cells mid-formula and saves the formula back in its cell (#946)", async () => {
    seedDemoRoster(3);
    await login({ userId: OWNER });
    openApp();
    await screen.findByRole("grid", { name: "신청자 명단" });
    const tabs = screen.getByRole("tablist", { name: "시트" });
    fireEvent.click(screen.getByRole("button", { name: "시트 추가" }));
    let grid = await screen.findByRole("grid", { name: "시트1" });

    fireEvent.mouseDown(cellAt(grid, 0, 0));
    fireEvent.keyDown(cellAt(grid, 0, 0), { key: "=" });
    fireEvent.change(within(grid).getByRole("textbox"), { target: { value: "=COUNTA(" } });
    const roster = within(tabs).getByRole("tab", { name: "참가자" });
    fireEvent.mouseDown(roster);
    fireEvent.click(roster);
    grid = await screen.findByRole("grid", { name: "신청자 명단" });
    const bar = screen.getByRole("textbox", { name: "수식 입력줄" });
    expect(bar).toHaveValue("=COUNTA(");
    fireEvent.mouseDown(cellAt(grid, 0, 0));
    fireEvent.mouseDown(cellAt(grid, 1, 0));
    expect(bar).toHaveValue("=COUNTA(참가자!A2");
    // Another tab's reference is drawn on that tab.
    expect(cellAt(grid, 1, 0).querySelector(".sheet-ref")).toHaveClass("is-pointing");
    fireEvent.mouseDown(within(grid).getByRole("button", { name: "A열 선택" }));
    fireEvent.mouseUp(window);
    expect(bar).toHaveValue("=COUNTA(참가자!A:A");
    fireEvent.change(bar, { target: { value: "=COUNTA(참가자!A:A)" } });
    fireEvent.keyDown(bar, { key: "Enter" });

    grid = await screen.findByRole("grid", { name: "시트1" });
    expect(cellAt(grid, 0, 0)).toHaveTextContent("3");
    await waitFor(() => expect(sheetDoc().tabs[0].cells["r:1|c:1"]?.v).toBe("=COUNTA([[roster!person]]:[[roster!person]])"));
  });
});

describe("sheet keys and clipboard as in Sheets", () => {
  async function newColumn() {
    seedDemoRoster(5);
    await login({ userId: OWNER });
    openApp();
    const grid = await screen.findByRole("grid", { name: "신청자 명단" });
    fireEvent.click(screen.getByRole("button", { name: "+ 열" }));
    await waitFor(() => expect(headers(grid)).toContain("새 열"));
    const c = headers(grid).indexOf("새 열");
    return { grid, c, letter: columnLetter(c) };
  }
  const nameBox = () => screen.getByRole("textbox", { name: "칸 주소" }) as HTMLInputElement;

  it("jumps with Ctrl+arrow to the edge of the filled cells, then to the next filled one", async () => {
    const { grid, c, letter } = await newColumn();
    type(grid, 0, c, "a");
    type(grid, 1, c, "b");
    type(grid, 3, c, "d");
    const down = () => fireEvent.keyDown(document.activeElement ?? cellAt(grid, 0, c), { key: "ArrowDown", ctrlKey: true });
    fireEvent.mouseDown(cellAt(grid, 0, c));
    fireEvent.keyDown(cellAt(grid, 0, c), { key: "ArrowDown", ctrlKey: true });
    await waitFor(() => expect(nameBox().value).toBe(`${letter}2`));
    down();
    await waitFor(() => expect(nameBox().value).toBe(`${letter}4`));
    down();
    await waitFor(() => expect(nameBox().value).toBe(`${letter}5`));
  });

  it("keeps a cut formula's references where it is pasted, and moves a copied one", async () => {
    const { grid, c, letter } = await newColumn();
    if (!navigator.clipboard) Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: vi.fn() } });
    const write = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
    type(grid, 0, c, "1");
    type(grid, 1, c, "2");
    type(grid, 2, c, `=${letter}1+${letter}2`);
    const bar = () => (screen.getByRole("textbox", { name: "수식 입력줄" }) as HTMLTextAreaElement).value;

    fireEvent.mouseDown(cellAt(grid, 2, c));
    fireEvent.keyDown(cellAt(grid, 2, c), { key: "c", ctrlKey: true });
    await waitFor(() => expect(write).toHaveBeenCalledTimes(1));
    fireEvent.mouseDown(cellAt(grid, 3, c));
    fireEvent.paste(cellAt(grid, 3, c), { clipboardData: { getData: () => write.mock.calls[0][0] } });
    await waitFor(() => expect(bar()).toBe(`=${letter}2+${letter}3`));

    fireEvent.mouseDown(cellAt(grid, 2, c));
    fireEvent.keyDown(cellAt(grid, 2, c), { key: "x", ctrlKey: true });
    await waitFor(() => expect(write).toHaveBeenCalledTimes(2));
    fireEvent.mouseDown(cellAt(grid, 4, c));
    fireEvent.paste(cellAt(grid, 4, c), { clipboardData: { getData: () => write.mock.calls[1][0] } });
    await waitFor(() => expect(bar()).toBe(`=${letter}1+${letter}2`));
  });

  it("breaks a line at the caret with Alt+Enter, keeps it in the formula bar and quotes it when copied", async () => {
    const { grid, c } = await newColumn();
    if (!navigator.clipboard) Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: vi.fn() } });
    const write = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
    fireEvent.mouseDown(cellAt(grid, 0, c));
    fireEvent.keyDown(cellAt(grid, 0, c), { key: "Enter" });
    const editor = within(grid).getByRole("textbox") as HTMLTextAreaElement;
    fireEvent.change(editor, { target: { value: "abcd" } });
    editor.setSelectionRange(2, 2);
    fireEvent.keyDown(editor, { key: "Enter", altKey: true });
    expect(editor.value).toBe("ab\ncd");
    fireEvent.keyDown(editor, { key: "Enter" });

    fireEvent.mouseDown(cellAt(grid, 0, c));
    expect((screen.getByRole("textbox", { name: "수식 입력줄" }) as HTMLTextAreaElement).value).toBe("ab\ncd");
    fireEvent.keyDown(cellAt(grid, 0, c), { key: "c", ctrlKey: true });
    await waitFor(() => expect(write).toHaveBeenCalled());
    expect(write.mock.calls[0][0]).toBe('"ab\ncd"');
  });
});
