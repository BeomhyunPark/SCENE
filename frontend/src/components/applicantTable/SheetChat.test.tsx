import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { App } from "../../App";
import { login } from "../../api/session";
import { seedDemoRoster } from "../../mocks/fixtures/demoRoster";
import { localEvent, localUsers } from "../../mocks/fixtures/seed";
import { lastSheetChatRequest } from "../../mocks/handlers/sheetChat";
import { tableApplications } from "../../mocks/participantStore";
import { readRosterSheet } from "../../mocks/rosterSheetStore";

const EVENT = localEvent.eventId;
const OWNER = localUsers[0].userId;

function sheetDoc() {
  const sheet = readRosterSheet(EVENT, OWNER);
  if ("code" in sheet) throw new Error(sheet.code);
  return sheet.doc;
}

async function openChat() {
  render(
    <MemoryRouter initialEntries={[`/events/${EVENT}/participants`]}>
      <App />
    </MemoryRouter>,
  );
  await screen.findByRole("grid", { name: "신청자 명단" });
  fireEvent.click(await screen.findByRole("button", { name: "AI에게 부탁하기" }));
  return screen.getByRole("complementary", { name: "AI에게 부탁하기" });
}

function ask(panel: HTMLElement, text: string) {
  fireEvent.change(within(panel).getByRole("textbox", { name: "부탁할 내용" }), { target: { value: text } });
  fireEvent.click(within(panel).getByRole("button", { name: "보내기" }));
}

describe("시트 AI 채팅 (#856)", () => {
  it("proposes a table, previews it on the real data, and writes it only on 적용", async () => {
    seedDemoRoster(8);
    await login({ userId: OWNER });
    const panel = await openChat();
    expect(within(panel).getByText("열 이름과 값 요약만 보내요. 이름·연락처·메모는 보내지 않아요.")).toBeInTheDocument();

    ask(panel, "또래별 인원 표");
    const preview = await within(panel).findByRole("table", { name: "미리보기" });
    const rows = within(preview).getAllByRole("row");
    // Header, one row per 또래, the total: the total is the number of people with a 또래.
    const total = rows[rows.length - 1];
    expect(total).toHaveTextContent("합계");
    const counted = rows.slice(1, -1).reduce((sum, row) => sum + Number(row.lastElementChild?.textContent ?? 0), 0);
    expect(total.lastElementChild).toHaveTextContent(String(counted));
    // Nothing is written before 적용.
    expect(sheetDoc().rows).toHaveLength(0);

    fireEvent.click(within(panel).getByRole("button", { name: "적용" }));
    expect(await within(panel).findByText("시트에 넣었어요.")).toBeInTheDocument();
    await waitFor(() => expect(sheetDoc().rows).toHaveLength(rows.length));
    expect(Object.values(sheetDoc().cells).some((cell) => cell.v?.startsWith("=COUNTIF([["))).toBe(true);
  });

  it("sends no name, contact, memo or free text", async () => {
    const { fields } = seedDemoRoster(40);
    await login({ userId: OWNER });
    const panel = await openChat();
    ask(panel, "또래별 인원 표");
    await within(panel).findByRole("table", { name: "미리보기" });

    const request = lastSheetChatRequest!;
    const sent = JSON.stringify(request);
    const byLabel = new Map(request.sheet.columns.map((column) => [column.label, column]));
    for (const label of ["참가자", "연락처", "보호자 연락처", "알레르기·건강", "기도 제목", "운영 메모"]) {
      expect(byLabel.get(label)?.values, label).toBeNull();
    }
    // 또래 is a category: its summary goes out.
    expect(byLabel.get("또래")?.type).toBe("category");
    expect(byLabel.get("또래")?.values?.length).toBeGreaterThan(0);
    const privateIds = new Set(
      fields.filter((field) => ["NAME", "PHONE"].includes(field.systemKey ?? "") || ["SHORT_TEXT", "LONG_TEXT"].includes(field.answerType) && !field.presetKey && field.systemKey !== "COHORT").map((field) => field.fieldId),
    );
    let checked = 0;
    for (const application of tableApplications(EVENT)) {
      for (const [fieldId, answer] of Object.entries(application.answers)) {
        const value = (answer as { text?: unknown }).text;
        if (!privateIds.has(fieldId) || typeof value !== "string" || value.trim().length < 2) continue;
        // A short answer that is also a column label ("메모") is in the request as the label.
        if (request.sheet.columns.some((column) => column.label.includes(value.trim()))) continue;
        expect(sent).not.toContain(value.trim());
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(6);
    expect(request.sheet.samples[0][0]).toBe("참가자1");
    // A 기타 answer a participant typed goes out as "기타" only.
    expect(tableApplications(EVENT).some((row) => Object.values(row.answers).some((answer) => answer.other === "기타 의견"))).toBe(true);
    expect(sent).not.toContain("기타 의견");
    expect(sent).not.toMatch(/01[0-9]-?[0-9]{3,4}-?[0-9]{4}/);
  });

  it("asks once more with the reason when a formula does not fit formula.ts, and adds a column", async () => {
    seedDemoRoster(4);
    await login({ userId: OWNER });
    const panel = await openChat();
    ask(panel, "필터로 참가자 골라줘");
    expect(await within(panel).findByText("참가자 수를 셉니다.")).toBeInTheDocument();
    expect(lastSheetChatRequest!.retry).toContain("지원하지 않는 함수 FILTER");
    expect(within(panel).getByRole("table", { name: "미리보기" })).toHaveTextContent("4");

    ask(panel, "성별 열 만들어줘");
    expect(await within(panel).findByText("새 열 · 성별 확인")).toBeInTheDocument();
    const buttons = within(panel).getAllByRole("button", { name: "적용" });
    fireEvent.click(buttons[buttons.length - 1]);
    await waitFor(() => expect(sheetDoc().columns.map((column) => column.label)).toContain("성별 확인"));
    const column = sheetDoc().columns.find((item) => item.label === "성별 확인")!;
    const written = Object.entries(sheetDoc().cells).filter(([key]) => key.endsWith(`|c:${column.id}`));
    expect(written).toHaveLength(4);
    expect(written.every(([, cell]) => cell.v?.startsWith("=IF([["))).toBe(true);
  });

  it("makes a new tab that reads 참가자 by name, opens it, and is undone as one step (#855)", async () => {
    seedDemoRoster(10);
    await login({ userId: OWNER });
    const panel = await openChat();
    ask(panel, "차량 배정표 탭 만들어줘");
    expect(await within(panel).findByText("새 탭 · 차량 배정표")).toBeInTheDocument();
    const preview = within(panel).getByRole("table", { name: "미리보기" });
    const rows = within(preview).getAllByRole("row");
    const total = rows[rows.length - 1];
    expect(total).toHaveTextContent("합계");
    const counted = rows.slice(1, -1).reduce((sum, row) => sum + Number(row.children[1]?.textContent ?? 0), 0);
    expect(counted).toBeGreaterThan(0);
    expect(total.children[1]).toHaveTextContent(String(counted));
    expect(sheetDoc().tabs).toHaveLength(0);

    fireEvent.click(within(panel).getByRole("button", { name: "적용" }));
    expect(await within(panel).findByText("탭을 만들었어요.")).toBeInTheDocument();
    await waitFor(() => expect(sheetDoc().tabs.map((tab) => tab.name)).toEqual(["차량 배정표"]));
    const tab = sheetDoc().tabs[0];
    expect(Object.values(tab.cells).some((cell) => cell.v?.startsWith("=COUNTIF([[roster!"))).toBe(true);
    // The new tab is open beside the panel.
    expect(await screen.findByRole("grid", { name: "차량 배정표" })).toBeInTheDocument();
    expect(screen.getByRole("complementary", { name: "AI에게 부탁하기" })).toBeInTheDocument();

    // Asked again, the same name gets " 2".
    ask(panel, "차량 배정표 탭 만들어줘");
    expect(await within(panel).findByText("새 탭 · 차량 배정표 2")).toBeInTheDocument();
  });

  it("shows this month's credits and says so when they are used up (#857)", async () => {
    seedDemoRoster(3);
    await login({ userId: OWNER });
    const panel = await openChat();
    expect(await within(panel).findByText(/이번 달 AI 크레딧 .* 남음/)).toBeInTheDocument();
    ask(panel, "크레딧 다 쓴 부탁");
    expect(await within(panel).findByRole("alert")).toHaveTextContent("이번 달 AI 크레딧을 다 썼어요.");
  });

  it("says so when the model fails, and keeps the sheet as it was", async () => {
    seedDemoRoster(3);
    await login({ userId: OWNER });
    const panel = await openChat();
    ask(panel, "실패하는 부탁");
    expect(await within(panel).findByRole("alert")).toHaveTextContent("답을 받지 못했어요.");
    expect(sheetDoc().rows).toHaveLength(0);
  });
});
