import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { http } from "msw";
import { describe, expect, it } from "vitest";
import { App } from "../../App";
import { login } from "../../api/session";
import { seedDemoRoster } from "../../mocks/fixtures/demoRoster";
import { localEvent, localUsers } from "../../mocks/fixtures/seed";
import { lastSheetChatRequest } from "../../mocks/handlers/sheetChat";
import { tableApplications } from "../../mocks/participantStore";
import { readRosterSheet } from "../../mocks/rosterSheetStore";
import { problem } from "../../mocks/problem";
import { server } from "../../mocks/server";
import { publishDeskRooms } from "../../mocks/deskRooms";
import { askFor as ask, openAsk } from "../../test/askWindow";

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
  return openAsk();
}

describe("시트 AI in AI에게 묻기 (#856, DEC-193)", () => {
  it("proposes a table, previews it on the real data, and writes it only on 시트에 넣기", async () => {
    seedDemoRoster(8);
    await login({ userId: OWNER });
    const panel = await openChat();
    ask(panel, "또래별 인원 표");
    const preview = await within(panel).findByRole("table", { name: "미리보기" });
    const rows = within(preview).getAllByRole("row");
    // Header, one row per 또래, the total: the total is the number of people with a 또래.
    const total = rows[rows.length - 1];
    expect(total).toHaveTextContent("합계");
    const counted = rows.slice(1, -1).reduce((sum, row) => sum + Number(row.lastElementChild?.textContent ?? 0), 0);
    expect(total.lastElementChild).toHaveTextContent(String(counted));
    // Nothing is written before 시트에 넣기.
    expect(sheetDoc().rows).toHaveLength(0);

    fireEvent.click(within(panel).getByRole("button", { name: "시트에 넣기" }));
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
    expect(await within(panel).findByText("참가자 수를 집계해요.")).toBeInTheDocument();
    expect(lastSheetChatRequest!.retry).toContain("지원하지 않는 함수 FILTER");
    expect(within(panel).getByRole("table", { name: "미리보기" })).toHaveTextContent("4");

    ask(panel, "성별 열 만들어줘");
    expect(await within(panel).findByText("새 열 · 성별 확인")).toBeInTheDocument();
    const buttons = within(panel).getAllByRole("button", { name: "시트에 넣기" });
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

    fireEvent.click(within(panel).getByRole("button", { name: "시트에 넣기" }));
    expect(await within(panel).findByText("탭을 만들었어요.")).toBeInTheDocument();
    await waitFor(() => expect(sheetDoc().tabs.map((tab) => tab.name)).toEqual(["차량 배정표"]));
    const tab = sheetDoc().tabs[0];
    expect(Object.values(tab.cells).some((cell) => cell.v?.startsWith("=COUNTIF([[roster!"))).toBe(true);
    // The new tab is open beside the panel.
    expect(await screen.findByRole("grid", { name: "차량 배정표" })).toBeInTheDocument();
    expect(screen.getByRole("complementary", { name: "AI에게 묻기" })).toBeInTheDocument();

    // Asked again, the same name gets " 2".
    ask(panel, "차량 배정표 탭 만들어줘");
    expect(await within(panel).findByText("새 탭 · 차량 배정표 2")).toBeInTheDocument();
  });

  it("says so when the model fails, keeps the sheet as it was and makes it again on the press", async () => {
    seedDemoRoster(3);
    await login({ userId: OWNER });
    server.use(http.post("/api/v1/operator/events/:eventId/roster-sheet/chat", () => problem(502, "AI_FAILED"), { once: true }));
    const panel = await openChat();
    ask(panel, "또래별 인원 표");
    expect(await within(panel).findByRole("alert")).toHaveTextContent("만들지 못했어요.");
    expect(sheetDoc().rows).toHaveLength(0);
    fireEvent.click(within(panel).getByRole("button", { name: "다시 만들기" }));
    expect(await within(panel).findByRole("table", { name: "미리보기" })).toBeInTheDocument();
  });

  it("keeps the conversation: recommends a tab, answers, rewrites the same tab and styles it (#869)", async () => {
    seedDemoRoster(9);
    const people = tableApplications(EVENT);
    // Rooms are published for some: the summary lists them with UNIQUE.
    const r301 = { roomId: "r301", name: "301호", locationNote: null };
    const r302 = { roomId: "r302", name: "302호", locationNote: null };
    publishDeskRooms(EVENT, Object.fromEntries(people.slice(0, 5).map((row, index) => [row.participantId, index < 3 ? r301 : r302])));
    await login({ userId: OWNER });
    const panel = await openChat();

    // 1. A recommended summary tab: 방 spills from UNIQUE, every 현재 상태 is counted.
    ask(panel, "새 탭 만들어서 뭔가 추리고 싶은데 뭘 만들지 추천해줘");
    expect(await within(panel).findByText("새 탭 · 참가 현황 요약")).toBeInTheDocument();
    expect(lastSheetChatRequest!.history).toEqual([]);
    const status = lastSheetChatRequest!.sheet.columns.find((column) => column.type === "status");
    expect(status?.options).toEqual(["미도착", "도착 예정", "도착"]);
    const preview = within(panel).getByRole("table", { name: "미리보기" });
    expect(preview).toHaveTextContent("301호");
    expect(preview).toHaveTextContent("302호");
    expect(preview).toHaveTextContent("도착 예정");
    fireEvent.click(within(panel).getByRole("button", { name: "시트에 넣기" }));
    await waitFor(() => expect(sheetDoc().tabs.map((tab) => tab.name)).toEqual(["참가 현황 요약"]));

    // 2. A question gets words, with the earlier turn and the tab sent along; nothing to apply.
    ask(panel, "참가자 늘어날 때마다 자동 갱신되는 거 맞지?");
    expect(await within(panel).findByText(/새 참가자도 자동으로 들어가요/)).toBeInTheDocument();
    expect(lastSheetChatRequest!.history).toEqual([
      expect.objectContaining({ kind: "TAB", tabName: "참가 현황 요약", applied: true }),
    ]);
    expect(lastSheetChatRequest!.tabs?.map((tab) => tab.name)).toEqual(["참가 현황 요약"]);
    expect(within(panel).queryAllByRole("button", { name: "시트에 넣기" })).toHaveLength(0);

    // 3. "그렇게 바꿔줘" changes the same tab instead of making another.
    ask(panel, "그럼 그렇게 바꿔줘");
    expect(await within(panel).findByText("탭 수정하기 · 참가 현황 요약")).toBeInTheDocument();
    expect(lastSheetChatRequest!.history?.map((turn) => turn.kind)).toEqual(["TAB", "ANSWER"]);
    fireEvent.click(within(panel).getByRole("button", { name: "탭 수정하기" }));
    expect(await within(panel).findByText("탭을 고쳤어요.")).toBeInTheDocument();
    await waitFor(() => expect(Object.values(sheetDoc().tabs[0].cells).filter((cell) => cell.v?.startsWith("=UNIQUE("))).toHaveLength(2));
    expect(sheetDoc().tabs).toHaveLength(1);

    // 4. "예쁘게" styles it with the sheet's own formats.
    ask(panel, "디자인도 예쁘게 해줄 수 있어?");
    expect(await within(panel).findByText(/머리행은 굵게/)).toBeInTheDocument();
    fireEvent.click(within(panel).getByRole("button", { name: "탭 수정하기" }));
    await waitFor(() => expect(sheetDoc().tabs[0].cells["r:1|c:1"]?.f).toMatchObject({ b: true, fill: "#e8f0fe" }));
    expect(sheetDoc().tabs[0].rules).toHaveLength(1);

    // Nothing read from the sheet went out with the conversation.
    const sent = JSON.stringify({ history: lastSheetChatRequest!.history, tabs: lastSheetChatRequest!.tabs });
    for (const row of people) {
      for (const answer of Object.values(row.answers)) {
        const value = (answer as { text?: unknown }).text;
        if (typeof value === "string" && value.trim().length >= 2 && !/^[0-9]+$/.test(value.trim())) expect(sent).not.toContain(value.trim());
      }
    }
  });

  it("goes to the sheet from another screen, and the conversation is there after a reload", async () => {
    seedDemoRoster(8);
    await login({ userId: OWNER });
    render(
      <MemoryRouter initialEntries={[`/events/${EVENT}/schedule`]}>
        <App />
      </MemoryRouter>,
    );
    let panel = await openAsk();
    ask(panel, "또래별 인원 표 만들어 줘");
    fireEvent.click(await within(panel).findByRole("button", { name: "참가 현황에서 만들기" }));
    await screen.findByRole("grid", { name: "신청자 명단" });
    panel = screen.getByRole("complementary", { name: "AI에게 묻기" });
    await within(panel).findByRole("table", { name: "미리보기" });

    cleanup();
    panel = await openChat();
    fireEvent.click(await within(panel).findByRole("button", { name: "시트에 넣기" }));
    expect(await within(panel).findByText("시트에 넣었어요.")).toBeInTheDocument();
    // The next ask still goes with the turns before.
    ask(panel, "표가 참가자 늘어날 때마다 자동 갱신되는 거 맞지?");
    await waitFor(() => expect(lastSheetChatRequest!.history).toEqual([expect.objectContaining({ ask: "또래별 인원 표 만들어 줘", applied: true })]));
  });

  it("drops what an earlier version kept on this device", async () => {
    seedDemoRoster(3);
    localStorage.setItem("scene.sheetChat.v1.someone.event", "{}");
    await login({ userId: OWNER });
    await openChat();
    expect(localStorage.getItem("scene.sheetChat.v1.someone.event")).toBeNull();
  });
});
