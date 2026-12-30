import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { login } from "../api/session";
import { readTalk } from "../mocks/askStore";
import { seedDemoRoster } from "../mocks/fixtures/demoRoster";
import { localEvent, localUsers } from "../mocks/fixtures/seed";
import { setLifecycle } from "../mocks/operatorStore";
import { problem } from "../mocks/problem";
import { server } from "../mocks/server";
import { createTask } from "../mocks/taskStore";
import { askFor, openAsk } from "../test/askWindow";

const EVENT = localEvent.eventId;
const OWNER = localUsers[0].userId;
const WAIT = { timeout: 4000 };
const PATH = "/api/v1/operator/events/:eventId/ask";

const open = (path = "") =>
  render(
    <MemoryRouter initialEntries={[`/events/${EVENT}${path}`]}>
      <App />
    </MemoryRouter>,
  );
const panelNow = () => screen.queryByRole("complementary", { name: "AI에게 묻기" });
const addTask = (title: string, dueDate: string | null) => createTask(EVENT, OWNER, { title, dueDate, startDate: dueDate });

describe("AI에게 묻기 (DEC-193)", () => {
  afterEach(() => vi.useRealTimers());

  it("answers a start chip and goes on from screen to screen", async () => {
    await login({ userId: OWNER });
    addTask("방 배정표 출력", "2026-01-21");
    open();
    const panel = await openAsk();
    fireEvent.click(await within(panel).findByRole("button", { name: "아직 안 끝난 할 일 뭐야?" }));
    expect(await within(panel).findByText(/개는 날짜가 지났어요/, {}, WAIT)).toBeInTheDocument();
    const task = within(panel).getByRole("link", { name: /방 배정표 출력/ });
    expect(task.getAttribute("href")).toMatch(new RegExp(`^/events/${EVENT}/tasks/.+`));

    // The link opens the task; the window stays as it was.
    fireEvent.click(task);
    await waitFor(() => expect(screen.getByRole("textbox", { name: "할 일 제목" })).toHaveValue("방 배정표 출력"), WAIT);
    const there = panelNow()!;
    expect(within(there).getByText("아직 안 끝난 할 일 뭐야?")).toBeInTheDocument();
    askFor(there, "차량별로 몇 명이야?");
    expect(await within(panelNow()!).findByText("아직 만든 차량이 없어요.", {}, WAIT)).toBeInTheDocument();
  });

  it("keeps the conversation when closed and after a reload, until 새 대화 is confirmed", async () => {
    await login({ userId: OWNER });
    open();
    let panel = await openAsk();
    askFor(panel, "아직 안 끝난 할 일 뭐야?");
    // Closed before the answer came: it is there when it opens again.
    fireEvent.click(within(panel).getByRole("button", { name: "닫기" }));
    expect(panelNow()).not.toBeInTheDocument();
    panel = await openAsk();
    expect(await within(panel).findByText(/할 일은/, {}, WAIT)).toBeInTheDocument();

    cleanup();
    open("/schedule");
    panel = await openAsk();
    expect(within(panel).getByText("아직 안 끝난 할 일 뭐야?")).toBeInTheDocument();

    fireEvent.click(within(panel).getByRole("button", { name: "새 대화" }));
    fireEvent.click(within(panel).getByRole("button", { name: "취소" }));
    expect(readTalk(EVENT, OWNER).turns).toHaveLength(1);
    fireEvent.click(within(panel).getByRole("button", { name: "새 대화" }));
    fireEvent.click(within(panel).getByRole("button", { name: "지우고 시작" }));
    // The start chips are back.
    expect(await within(panel).findByRole("button", { name: "아직 안 끝난 할 일 뭐야?" }, WAIT)).toBeInTheDocument();
    expect(readTalk(EVENT, OWNER).turns).toHaveLength(0);
  });

  it("shows five of a long list, then all of it in place", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-22T07:20:00Z") });
    seedDemoRoster(48, EVENT);
    setLifecycle(EVENT, "ACTIVE", 2);
    await login({ userId: OWNER });
    open("/schedule");
    const panel = await openAsk();
    askFor(panel, "아직 안 온 사람 누구야?");
    const all = await within(panel).findByRole("button", { name: "모두 보기" }, WAIT);
    const count = Number(/(\d+)명이에요/.exec(within(panel).getByText(/아직 안 온 사람은/).textContent)?.[1]);
    const turn = within(panel).getByText("아직 안 온 사람 누구야?").closest("li")!;
    const people = () => within(turn).getAllByRole("listitem");
    expect(people()).toHaveLength(5);
    fireEvent.click(all);
    expect(people()).toHaveLength(count);
    expect(within(panel).getByRole("link", { name: "현장 운영" })).toHaveAttribute("href", `/events/${EVENT}/field`);
  });

  it("puts 지금 할 일 in order with a button each", async () => {
    await login({ userId: OWNER });
    open("/schedule");
    const panel = await openAsk();
    askFor(panel, "지금 뭐부터 하면 돼?");
    const button = await within(panel).findByRole("button", { name: "행사 설정" }, WAIT);
    fireEvent.click(button);
    expect(await screen.findByRole("heading", { level: 1, name: "행사 설정" }, WAIT)).toBeInTheDocument();
    expect(panelNow()).toBeInTheDocument();
  });

  it.each([
    ["크레딧 다 쓴 질문", "이번 달 AI 크레딧을 다 썼어요."],
    ["실패하는 질문", "답을 받지 못했어요. 다시 보내 주세요."],
  ])("says why there is no answer and keeps the text (%s)", async (text, message) => {
    await login({ userId: OWNER });
    open("/schedule");
    const panel = await openAsk();
    askFor(panel, text);
    expect(await within(panel).findByRole("alert", {}, WAIT)).toHaveTextContent(message);
    expect(within(panel).getByRole("textbox", { name: "물어볼 내용" })).toHaveValue(text);
  });

  it("tells the daily limit apart", async () => {
    await login({ userId: OWNER });
    server.use(http.post(PATH, () => problem(429, "AI_DAILY_LIMIT")));
    open("/schedule");
    const panel = await openAsk();
    askFor(panel, "뭐 하지");
    expect(await within(panel).findByRole("alert", {}, WAIT)).toHaveTextContent("오늘은 더 물어볼 수 없어요.");
  });

  it("is inside an event only, and not there when the server says no", async () => {
    await login({ userId: OWNER });
    render(
      <MemoryRouter initialEntries={["/events"]}>
        <App />
      </MemoryRouter>,
    );
    await screen.findByRole("link", { name: new RegExp(localEvent.name) }, WAIT);
    expect(screen.queryByRole("button", { name: "AI에게 묻기" })).not.toBeInTheDocument();
    cleanup();

    let asked = 0;
    server.use(
      http.get(PATH, () => {
        asked += 1;
        return HttpResponse.json({ available: false, mayChange: false, starts: [], turns: [] });
      }),
    );
    open("/schedule");
    await waitFor(() => expect(asked).toBeGreaterThan(0), WAIT);
    await screen.findByRole("heading", { level: 1, name: "일정표" }, WAIT);
    expect(screen.queryByRole("button", { name: "AI에게 묻기" })).not.toBeInTheDocument();
  });

  it("leaves out one turn it cannot read, not the conversation", async () => {
    await login({ userId: OWNER });
    const turn = (turnId: string, answer: unknown) => ({ turnId, text: `질문 ${turnId}`, answer, outcome: null, askedAt: "2027-01-01T00:00:00Z" });
    server.use(
      http.get(PATH, () =>
        HttpResponse.json({ available: true, mayChange: false, starts: [], turns: [turn("1", { kind: "LATER" }), turn("2", { kind: "TOLD", say: "아직 없어요." })] }),
      ),
    );
    open("/schedule");
    const panel = await openAsk();
    expect(within(panel).getByText("아직 없어요.")).toBeInTheDocument();
    expect(within(panel).queryByText("질문 1")).not.toBeInTheDocument();
  });
});
