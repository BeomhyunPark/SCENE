import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "../api/queryClient";
import { login } from "../api/session";
import { localEvent, localUsers } from "../mocks/fixtures/seed";
import { operatorRequests } from "../mocks/operatorStore";
import { setSchedulePeriod } from "../mocks/scheduleStore";
import { createTask as createTaskInStore, removeTask, tasksFor } from "../mocks/taskStore";
import { EventTasks } from "./EventTasks";
import { TaskDetail } from "./TaskDetail";

function renderTasks(search = "") {
  return render(
    <QueryClientProvider client={createQueryClient()}>
      <MemoryRouter initialEntries={[`/events/${localEvent.eventId}/tasks${search}`]}>
        <Routes>
          <Route path="/events/:eventId/tasks" element={<EventTasks />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("event tasks", () => {
  it("renders the list and adds a task without a sort query", async () => {
    await login({ userId: localUsers[0].userId });
    renderTasks();
    expect(await screen.findByRole("link", { name: /안내문 출력/ }, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.getByText("1/2")).toBeInTheDocument();
    // The create form waits behind "+ 업무 추가" (#493, Figma P07-D02).
    expect(screen.queryByRole("textbox", { name: "할 일 제목" })).not.toBeInTheDocument();
    const opener = await screen.findByRole("button", { name: "할 일 추가" });
    opener.focus();
    fireEvent.click(opener);
    const drawer = screen.getByRole("dialog", { name: "새 할 일 만들기" });
    expect(within(drawer).getByRole("textbox", { name: "할 일 제목" })).toHaveFocus();
    fireEvent.change(within(drawer).getByRole("textbox", { name: "할 일 제목" }), {
      target: { value: "간식 구매" },
    });
    fireEvent.click(within(drawer).getByRole("button", { name: "할 일 만들기" }));
    expect(await screen.findByRole("link", { name: /간식 구매/ })).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "새 할 일 만들기" })).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
    const listed = operatorRequests.find((request) => request.method === "GET" && request.url.includes("/tasks"));
    expect(listed?.url).not.toContain("sort");
    const created = operatorRequests.find((request) => request.method === "POST" && request.url.endsWith("/tasks"));
    expect(created?.body).toEqual({ title: "간식 구매" });
  });

  it("sends the description from the create drawer and keeps it off the list", async () => {
    await login({ userId: localUsers[0].userId });
    renderTasks();
    fireEvent.click(await screen.findByRole("button", { name: "할 일 추가" }, { timeout: 4000 }));
    const drawer = screen.getByRole("dialog", { name: "새 할 일 만들기" });
    fireEvent.change(within(drawer).getByRole("textbox", { name: "할 일 제목" }), { target: { value: "현수막 주문" } });
    fireEvent.change(within(drawer).getByRole("textbox", { name: /내용/ }), { target: { value: "시안 확인\n수량 2개" } });
    fireEvent.click(within(drawer).getByRole("button", { name: "할 일 만들기" }));
    expect(await screen.findByRole("link", { name: /현수막 주문/ })).toBeInTheDocument();
    const created = operatorRequests.find((request) => request.method === "POST" && request.url.endsWith("/tasks"));
    expect(created?.body).toEqual({ title: "현수막 주문", description: "시안 확인\n수량 2개" });
    expect(screen.queryByText(/수량 2개/)).not.toBeInTheDocument();
  });

  it("hides the add button when the operator cannot write tasks", async () => {
    await login({ userId: localUsers[2].userId });
    renderTasks();
    expect(await screen.findByRole("link", { name: /안내문 출력/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "할 일 추가" })).not.toBeInTheDocument();
    // #667: 추천 목록과 "선택한 업무 추가"도 보이지 않는다.
    expect(screen.queryByRole("button", { name: "추천 할 일 보기" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "추천 할 일" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /선택한 할 일 추가/ })).not.toBeInTheDocument();
  });

  it("creates a task with a primary assignee and secondaries picked in the drawer (#834)", async () => {
    await login({ userId: localUsers[0].userId });
    renderTasks();
    fireEvent.click(await screen.findByRole("button", { name: "할 일 추가" }, { timeout: 4000 }));
    const drawer = screen.getByRole("dialog", { name: "새 할 일 만들기" });
    fireEvent.change(within(drawer).getByRole("textbox", { name: "할 일 제목" }), { target: { value: "현수막 주문" } });
    // 부담당자는 주 담당자를 고른 뒤에 열린다.
    expect(within(drawer).queryByRole("group", { name: "부담당자" })).not.toBeInTheDocument();
    fireEvent.click(within(drawer).getByRole("combobox", { name: "주 담당자" }));
    fireEvent.click(await screen.findByRole("option", { name: "Local manager" }));
    const secondaries = await within(drawer).findByRole("group", { name: "부담당자" });
    expect(within(secondaries).queryByRole("button", { name: "Local manager" })).not.toBeInTheDocument();
    const staff = within(secondaries).getByRole("button", { name: "Local staff" });
    fireEvent.click(staff);
    fireEvent.click(within(secondaries).getByRole("button", { name: "Local owner" }));
    // 다시 누르면 빠진다.
    fireEvent.click(within(secondaries).getByRole("button", { name: "Local owner" }));
    expect(staff).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(within(drawer).getByRole("button", { name: "할 일 만들기" }));
    const row = await screen.findByRole("link", { name: /현수막 주문/ });
    expect(row).toHaveTextContent("Local manager 외 1명");
    const created = operatorRequests.filter((request) => request.method === "POST" && request.url.endsWith("/tasks")).at(-1);
    expect(created?.body).toEqual({
      title: "현수막 주문",
      primaryAssigneeUserId: localUsers[1].userId,
      secondaryAssigneeUserIds: [localUsers[2].userId],
    });
  });

  it("asks for a title, then closes with Esc or 취소 without creating", async () => {
    await login({ userId: localUsers[0].userId });
    renderTasks();
    fireEvent.click(await screen.findByRole("button", { name: "할 일 추가" }, { timeout: 4000 }));
    const drawer = screen.getByRole("dialog", { name: "새 할 일 만들기" });
    fireEvent.click(within(drawer).getByRole("button", { name: "할 일 만들기" }));
    expect(within(drawer).getByRole("alert")).toHaveTextContent("할 일 제목을 입력해 주세요.");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "할 일 추가" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "취소" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(operatorRequests.some((request) => request.method === "POST" && request.url.endsWith("/tasks"))).toBe(false);
  });
});

describe("task month (#475)", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  function wideScreen() {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("min-width"), media: query, addEventListener() {}, removeEventListener() {} }));
  }

  async function addDated(title: string, startDate: string, dueDate: string) {
    fireEvent.click(await screen.findByRole("button", { name: "할 일 추가" }, { timeout: 4000 }));
    const drawer = screen.getByRole("dialog", { name: "새 할 일 만들기" });
    fireEvent.change(within(drawer).getByRole("textbox", { name: "할 일 제목" }), { target: { value: title } });
    fireEvent.change(within(drawer).getByLabelText("시작일"), { target: { value: startDate } });
    fireEvent.change(within(drawer).getByLabelText("마감일"), { target: { value: dueDate } });
    fireEvent.click(within(drawer).getByRole("button", { name: "할 일 만들기" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "새 할 일 만들기" })).not.toBeInTheDocument());
  }

  it("adds a task with a period and shows it across its days in the month, with the event period and undated tasks", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-05T03:00:00Z"));
    wideScreen();
    setSchedulePeriod(localEvent.eventId, "2027-01-22", "2027-01-24");
    await login({ userId: localUsers[0].userId });
    renderTasks();
    await addDated("숙소 확정", "2027-01-11", "2027-01-13");
    const created = operatorRequests.filter((request) => request.method === "POST" && request.url.endsWith("/tasks")).at(-1);
    expect(created?.body).toEqual({ title: "숙소 확정", startDate: "2027-01-11", dueDate: "2027-01-13" });
    fireEvent.click(screen.getByRole("button", { name: "목록" }));
    expect(await screen.findByText("1/11–1/13")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "월" }));
    const grid = screen.getByRole("grid", { name: "2027년 1월" });
    for (const day of ["11", "12", "13"]) {
      const cell = within(grid).getByRole("gridcell", { name: new RegExp(`^1월 ${day}일 .* 할 일 1개$`) });
      expect(within(cell).getByRole("button", { name: "숙소 확정" })).toBeInTheDocument();
    }
    expect(within(grid).getByRole("gridcell", { name: /^1월 22일 \(금\)$/ })).toHaveClass("task-month__day--event");
    expect(within(grid).getByRole("gridcell", { name: /^1월 5일/ })).toHaveClass("task-month__day--today");
    // The seeded checklist task has no date: it waits below the month.
    expect(within(screen.getByRole("region", { name: "날짜 없는 할 일" })).getByRole("link", { name: /안내문 출력/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "다음 달" }));
    expect(screen.getByRole("grid", { name: "2027년 2월" })).toBeInTheDocument();
  });

  it("opens a month task in a side drawer and keeps the month being viewed (#694)", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-05T03:00:00Z"));
    wideScreen();
    await login({ userId: localUsers[0].userId });
    render(
      <QueryClientProvider client={createQueryClient()}>
        <MemoryRouter initialEntries={[`/events/${localEvent.eventId}/tasks`]}>
          <Routes>
            <Route path="/events/:eventId/tasks" element={<EventTasks />} />
            <Route path="/events/:eventId/tasks/:taskId" element={<TaskDetail />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    await addDated("숙소 확정", "2027-02-11", "2027-02-12");
    fireEvent.click(screen.getByRole("button", { name: "월" }));
    fireEvent.click(screen.getByRole("button", { name: "다음 달" }));
    fireEvent.click(within(screen.getByRole("grid", { name: "2027년 2월" })).getAllByRole("button", { name: "숙소 확정" })[0]);
    const drawer = await screen.findByRole("dialog", { name: "할 일" }, { timeout: 4000 });
    expect(await within(drawer).findByRole("textbox", { name: "할 일 제목" })).toHaveValue("숙소 확정");
    fireEvent.click(within(drawer).getByRole("button", { name: "닫기" }));
    expect(screen.queryByRole("dialog", { name: "할 일" })).not.toBeInTheDocument();
    expect(screen.getByRole("grid", { name: "2027년 2월" })).toBeInTheDocument();
  });

  it("draws the month even before any task exists", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-05T03:00:00Z"));
    wideScreen();
    const owner = localUsers[0].userId;
    const existing = tasksFor(localEvent.eventId, owner);
    if (Array.isArray(existing)) existing.forEach((task) => removeTask(localEvent.eventId, task.taskId, owner));
    await login({ userId: owner });
    renderTasks();
    expect(await screen.findByText("아직 할 일이 없어요")).toBeInTheDocument();
    expect(screen.getByRole("grid", { name: "2027년 1월" })).toBeInTheDocument();
  });

  it("opens on the month, lists the tabs as 월 / 목록 / 나의 할 일, and keeps the list in the address (#832)", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-05T03:00:00Z"));
    wideScreen();
    await login({ userId: localUsers[0].userId });
    renderTasks();
    expect(await screen.findByRole("grid", { name: "2027년 1월" }, { timeout: 4000 })).toBeInTheDocument();
    const tabs = within(screen.getByRole("group", { name: "보기" })).getAllByRole("button");
    expect(tabs.map((tab) => tab.textContent)).toEqual(["월", "목록", "나의 할 일"]);
    expect(tabs[0]).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "목록" }));
    expect(screen.queryByRole("grid")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /안내문 출력/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "목록" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "월" }));
    expect(await screen.findByRole("grid", { name: "2027년 1월" })).toBeInTheDocument();
  });

  it("groups the list by status and narrows it by title (Figma P07-01)", async () => {
    const owner = localUsers[0].userId;
    createTaskInStore(localEvent.eventId, owner, { title: "차량 탑승 인원 확인", dueDate: "2027-01-20" });
    await login({ userId: owner });
    renderTasks("?view=list");
    const todo = await screen.findByRole("region", { name: "시작 전" }, { timeout: 4000 });
    expect(within(todo).getByRole("link", { name: /차량 탑승 인원 확인/ })).toBeInTheDocument();
    expect(within(todo).getByRole("heading", { name: /시작 전/ })).toHaveTextContent(/\d+개/);
    fireEvent.change(screen.getByRole("searchbox", { name: "할 일 검색" }), { target: { value: "탑승" } });
    expect(screen.getByRole("link", { name: /차량 탑승 인원 확인/ })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /안내문 출력/ })).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole("searchbox", { name: "할 일 검색" }), { target: { value: "없는 제목" } });
    expect(screen.getByText("찾는 할 일이 없어요.")).toBeInTheDocument();
  });

  it("keeps the month and the month being viewed after deleting an undated task (#832)", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-05T03:00:00Z"));
    wideScreen();
    await login({ userId: localUsers[0].userId });
    render(
      <QueryClientProvider client={createQueryClient()}>
        <MemoryRouter initialEntries={[`/events/${localEvent.eventId}/tasks`]}>
          <Routes>
            <Route path="/events/:eventId/tasks" element={<EventTasks />} />
            <Route path="/events/:eventId/tasks/:taskId" element={<TaskDetail />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    await screen.findByRole("grid", { name: "2027년 1월" }, { timeout: 4000 });
    fireEvent.click(screen.getByRole("button", { name: "다음 달" }));
    fireEvent.click(await screen.findByRole("link", { name: /안내문 출력/ }));
    fireEvent.click(await screen.findByRole("button", { name: "할 일 삭제" }, { timeout: 4000 }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "삭제" }));
    expect(await screen.findByRole("grid", { name: "2027년 2월" }, { timeout: 4000 })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("link", { name: /안내문 출력/ })).not.toBeInTheDocument());
  });

  it("strikes a finished task on every day of its period, not only the first (#832)", () => {
    const css = readFileSync("src/components/TaskMonth.css", "utf8");
    // The strike is a line across the whole bar; no rule may turn it off for the days after the first.
    const line = /\.task-month__task--closed::after\s*{([^}]*)}/s.exec(css)?.[1] ?? "";
    expect(line).toMatch(/left:\s*0/);
    expect(line).toMatch(/right:\s*0/);
    expect(css).not.toMatch(/--closed\s*{[^}]*text-decoration:\s*none/s);
  });

  it("opens the create drawer with the period when days are pressed on the month", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-05T03:00:00Z"));
    wideScreen();
    await login({ userId: localUsers[0].userId });
    renderTasks();
    fireEvent.click(await screen.findByRole("button", { name: "월" }, { timeout: 4000 }));
    await screen.findByRole("button", { name: "할 일 추가" });
    const grid = screen.getByRole("grid", { name: "2027년 1월" });
    fireEvent.pointerDown(within(grid).getByRole("gridcell", { name: /^1월 14일/ }));
    fireEvent.pointerEnter(within(grid).getByRole("gridcell", { name: /^1월 16일/ }));
    fireEvent.pointerUp(within(grid).getByRole("gridcell", { name: /^1월 16일/ }));
    const drawer = screen.getByRole("dialog", { name: "새 할 일 만들기" });
    expect(within(drawer).getByLabelText("시작일")).toHaveValue("2027-01-14");
    expect(within(drawer).getByLabelText("마감일")).toHaveValue("2027-01-16");
    fireEvent.change(within(drawer).getByRole("textbox", { name: "할 일 제목" }), { target: { value: "차량 배차표" } });
    fireEvent.click(within(drawer).getByRole("button", { name: "할 일 만들기" }));
    expect((await within(grid).findAllByRole("button", { name: "차량 배차표" }, { timeout: 4000 })).length).toBeGreaterThan(0);
    const created = operatorRequests.filter((request) => request.method === "POST" && request.url.endsWith("/tasks")).at(-1);
    expect(created?.body).toEqual({ title: "차량 배차표", startDate: "2027-01-14", dueDate: "2027-01-16" });
  });

  it("shows the month as a list by day on a phone", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-05T03:00:00Z"));
    await login({ userId: localUsers[0].userId });
    renderTasks();
    await addDated("명찰 주문", "2027-01-08", "2027-01-08");
    fireEvent.click(screen.getByRole("button", { name: "월" }));
    const list = screen.getByRole("list", { name: "2027년 1월" });
    const day = within(list).getByText("1월 8일 (금)").closest("li")!;
    expect(within(day).getByRole("button", { name: "명찰 주문" })).toBeInTheDocument();
    expect(within(list).getByText("오늘")).toBeInTheDocument();
  });

  it("refuses a start date after the due date", async () => {
    await login({ userId: localUsers[0].userId });
    renderTasks();
    fireEvent.click(await screen.findByRole("button", { name: "할 일 추가" }, { timeout: 4000 }));
    const drawer = screen.getByRole("dialog", { name: "새 할 일 만들기" });
    fireEvent.change(within(drawer).getByRole("textbox", { name: "할 일 제목" }), { target: { value: "거꾸로" } });
    fireEvent.change(within(drawer).getByLabelText("시작일"), { target: { value: "2027-01-20" } });
    fireEvent.change(within(drawer).getByLabelText("마감일"), { target: { value: "2027-01-10" } });
    // The date fields bound each other, so the browser stops the form before it is sent.
    expect(within(drawer).getByLabelText("시작일")).toBeInvalid();
    fireEvent.click(within(drawer).getByRole("button", { name: "할 일 만들기" }));
    expect(operatorRequests.some((request) => request.method === "POST" && (request.body as { title?: string } | undefined)?.title === "거꾸로")).toBe(false);
  });

  it("creates a task with a time picked on a 10-minute step and shows the time before the title, in time order (#833)", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-05T03:00:00Z"));
    wideScreen();
    const owner = localUsers[0].userId;
    createTaskInStore(localEvent.eventId, owner, { title: "오후 리허설", dueDate: "2027-01-12", dueTime: "15:00" });
    await login({ userId: owner });
    renderTasks();
    fireEvent.click(await screen.findByRole("button", { name: "할 일 추가" }, { timeout: 4000 }));
    const drawer = screen.getByRole("dialog", { name: "새 할 일 만들기" });
    fireEvent.change(within(drawer).getByRole("textbox", { name: "할 일 제목" }), { target: { value: "장비 점검" } });
    // One row like a calendar app: [시작일] [시작 시각] – [마감 시각] [마감일]. A time chip shows once its date is set.
    expect(within(drawer).queryByRole("combobox", { name: "마감 시각" })).not.toBeInTheDocument();
    fireEvent.change(within(drawer).getByLabelText("마감일"), { target: { value: "2027-01-12" } });
    expect(within(drawer).getByRole("group", { name: "기간" })).toHaveTextContent("1월 12일");
    // 종일이 켜진 채로 시작해 날짜 칸만 보인다. 끄면 날짜가 있는 쪽에만 시각 칸이 나온다.
    expect(within(drawer).getByRole("checkbox", { name: "종일" })).toBeChecked();
    expect(within(drawer).queryByRole("combobox", { name: "마감 시각" })).not.toBeInTheDocument();
    fireEvent.click(within(drawer).getByRole("checkbox", { name: "종일" }));
    expect(within(drawer).queryByRole("combobox", { name: "시작 시각" })).not.toBeInTheDocument();
    expect(drawer).not.toHaveTextContent("시각 없음");
    const dueTime = within(drawer).getByRole("combobox", { name: "마감 시각" });
    fireEvent.click(dueTime);
    expect(screen.queryByRole("option", { name: "오전 9:05" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("option", { name: "오전 9:30" }));
    expect(dueTime).toHaveTextContent("오전 9:30");
    fireEvent.click(within(drawer).getByRole("button", { name: "할 일 만들기" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "새 할 일 만들기" })).not.toBeInTheDocument());
    const created = operatorRequests.filter((request) => request.method === "POST" && request.url.endsWith("/tasks")).at(-1);
    expect(created?.body).toEqual({ title: "장비 점검", dueDate: "2027-01-12", dueTime: "09:30" });
    // The month opens first (#832); the list comes from its tab.
    fireEvent.click(screen.getByRole("button", { name: "목록" }));
    await screen.findByRole("link", { name: /장비 점검/ });

    // The list: the time sits before the title, and 09:30 comes before 15:00 on the same day.
    const titles = screen.getAllByRole("link").map((link) => link.querySelector(".event-tasks__title")?.textContent).filter(Boolean);
    expect(titles.indexOf("09:30장비 점검")).toBeLessThan(titles.indexOf("15:00오후 리허설"));

    fireEvent.click(screen.getByRole("button", { name: "월" }));
    const cell = within(screen.getByRole("grid", { name: "2027년 1월" })).getByRole("gridcell", { name: /^1월 12일 .* 할 일 2개$/ });
    expect(within(cell).getAllByRole("button").map((button) => button.textContent)).toEqual(["09:30장비 점검", "15:00오후 리허설"]);
  });

  it("creates an all-day task without times, and drops times typed before 종일 is turned back on", async () => {
    wideScreen();
    await login({ userId: localUsers[0].userId });
    renderTasks();
    fireEvent.click(await screen.findByRole("button", { name: "할 일 추가" }, { timeout: 4000 }));
    const drawer = screen.getByRole("dialog", { name: "새 할 일 만들기" });
    fireEvent.change(within(drawer).getByRole("textbox", { name: "할 일 제목" }), { target: { value: "종일 점검" } });
    fireEvent.change(within(drawer).getByLabelText("마감일"), { target: { value: "2027-01-14" } });
    fireEvent.click(within(drawer).getByRole("checkbox", { name: "종일" }));
    expect(within(drawer).getByRole("combobox", { name: "마감 시각" })).toBeInTheDocument();
    fireEvent.click(within(drawer).getByRole("checkbox", { name: "종일" }));
    expect(within(drawer).queryByRole("combobox", { name: "마감 시각" })).not.toBeInTheDocument();
    fireEvent.click(within(drawer).getByRole("button", { name: "할 일 만들기" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "새 할 일 만들기" })).not.toBeInTheDocument());
    const created = operatorRequests.filter((request) => request.method === "POST" && request.url.endsWith("/tasks")).at(-1);
    expect(created?.body).toEqual({ title: "종일 점검", dueDate: "2027-01-14" });
  });

  describe("+N개 (더보기)", () => {
    function renderMonth() {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2027-01-05T03:00:00Z"));
      return render(
        <QueryClientProvider client={createQueryClient()}>
          <MemoryRouter initialEntries={[`/events/${localEvent.eventId}/tasks`]}>
            <Routes>
              <Route path="/events/:eventId/tasks" element={<EventTasks />} />
              <Route path="/events/:eventId/tasks/:taskId" element={<TaskDetail />} />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>,
      );
    }

    function seedBusyDay() {
      const owner = localUsers[0].userId;
      createTaskInStore(localEvent.eventId, owner, { title: "오후 리허설", dueDate: "2027-01-12", dueTime: "15:00" });
      createTaskInStore(localEvent.eventId, owner, { title: "하루 종일 A", dueDate: "2027-01-12" });
      createTaskInStore(localEvent.eventId, owner, { title: "하루 종일 B", dueDate: "2027-01-12" });
      createTaskInStore(localEvent.eventId, owner, { title: "하루 종일 C", dueDate: "2027-01-12" });
      createTaskInStore(localEvent.eventId, owner, { title: "아침 점검", dueDate: "2027-01-12", dueTime: "08:00" });
    }

    it("opens the day's tasks (all-day first, then by time) without opening 새 할 일 만들기, and closes on Esc", async () => {
      wideScreen();
      seedBusyDay();
      await login({ userId: localUsers[0].userId });
      renderMonth();
      const grid = await screen.findByRole("grid", { name: "2027년 1월" }, { timeout: 4000 });
      const more = within(grid).getByRole("button", { name: /^\+\d개$/ });
      fireEvent.pointerDown(more);
      fireEvent.pointerUp(more);
      fireEvent.click(more);
      expect(screen.queryByRole("dialog", { name: "새 할 일 만들기" })).not.toBeInTheDocument();
      const popover = screen.getByRole("dialog", { name: "1월 12일 (화)" });
      expect(more).toHaveAttribute("aria-expanded", "true");
      const names = within(popover).getAllByRole("button").map((button) => button.textContent);
      expect(names.slice(0, 3).sort()).toEqual(["하루 종일 A", "하루 종일 B", "하루 종일 C"]);
      expect(names.slice(3)).toEqual(["08:00아침 점검", "15:00오후 리허설"]);
      expect(popover).toContainElement(document.activeElement as HTMLElement);
      fireEvent.keyDown(document, { key: "Escape" });
      expect(screen.queryByRole("dialog", { name: "1월 12일 (화)" })).not.toBeInTheDocument();
      expect(more).toHaveFocus();
    });

    it("closes on a press outside, and a task in it opens its detail", async () => {
      wideScreen();
      seedBusyDay();
      await login({ userId: localUsers[0].userId });
      renderMonth();
      const grid = await screen.findByRole("grid", { name: "2027년 1월" }, { timeout: 4000 });
      fireEvent.click(within(grid).getByRole("button", { name: /^\+\d개$/ }));
      expect(screen.getByRole("dialog", { name: "1월 12일 (화)" })).toBeInTheDocument();
      fireEvent.pointerDown(document.body);
      expect(screen.queryByRole("dialog", { name: "1월 12일 (화)" })).not.toBeInTheDocument();
      fireEvent.click(within(grid).getByRole("button", { name: /^\+\d개$/ }));
      fireEvent.click(within(screen.getByRole("dialog", { name: "1월 12일 (화)" })).getByRole("button", { name: "08:00아침 점검" }));
      expect(await screen.findByRole("textbox", { name: "할 일 제목" })).toHaveValue("아침 점검");
    });

    it("is a bottom sheet on a phone", async () => {
      vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("min-width") || query.includes("max-width: 640"), media: query, addEventListener() {}, removeEventListener() {} }));
      seedBusyDay();
      await login({ userId: localUsers[0].userId });
      renderMonth();
      const grid = await screen.findByRole("grid", { name: "2027년 1월" }, { timeout: 4000 });
      fireEvent.click(within(grid).getByRole("button", { name: /^\+\d개$/ }));
      expect(screen.getByRole("dialog", { name: "1월 12일 (화)" })).toHaveAttribute("aria-modal", "true");
    });
  });

  it("is refused by the server when a start comes without a due date or after it", () => {
    const owner = localUsers[0].userId;
    expect(createTaskInStore(localEvent.eventId, owner, { title: "시작만", startDate: "2027-01-10" })).toMatchObject({ code: "VALIDATION_FAILED", errors: [{ field: "dueDate" }] });
    expect(createTaskInStore(localEvent.eventId, owner, { title: "거꾸로", startDate: "2027-01-20", dueDate: "2027-01-10" })).toMatchObject({ code: "VALIDATION_FAILED", errors: [{ field: "dueDate" }] });
    expect(createTaskInStore(localEvent.eventId, owner, { title: "날짜 아님", dueDate: "1월 10일" })).toMatchObject({ code: "VALIDATION_FAILED", errors: [{ field: "dueDate" }] });
    expect(createTaskInStore(localEvent.eventId, owner, { title: "하루", dueDate: "2027-01-10" })).toMatchObject({ startDate: null, dueDate: "2027-01-10" });
  });
});


describe("my tasks (#1139)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows only my open tasks grouped by due date and keeps the choice in the address", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-13T03:00:00Z"));
    const owner = localUsers[0].userId;
    const other = localUsers[1].userId;
    createTaskInStore(localEvent.eventId, owner, { title: "지난 내 일", dueDate: "2027-01-11", primaryAssigneeUserId: owner });
    createTaskInStore(localEvent.eventId, owner, { title: "이번 주 내 일", dueDate: "2027-01-15", primaryAssigneeUserId: other, secondaryAssigneeUserIds: [owner] });
    createTaskInStore(localEvent.eventId, owner, { title: "다음 달 내 일", dueDate: "2027-02-20", primaryAssigneeUserId: owner });
    createTaskInStore(localEvent.eventId, owner, { title: "남의 일", dueDate: "2027-01-11", primaryAssigneeUserId: other });
    await login({ userId: owner });
    renderTasks("?scope=mine");
    expect(await screen.findByRole("heading", { name: "마감 지남" }, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "이번 주" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "그 뒤" })).toBeInTheDocument();
    const late = screen.getByRole("region", { name: "마감 지남" });
    expect(within(late).getByRole("link", { name: /지난 내 일/ })).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "이번 주" })).getByRole("link", { name: /이번 주 내 일/ })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /남의 일/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "나의 할 일", pressed: true })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "월" }));
    expect(screen.queryByRole("heading", { name: "마감 지남" })).not.toBeInTheDocument();
  });

  it("says so briefly when I hold no open task", async () => {
    await login({ userId: localUsers[2].userId });
    renderTasks("?scope=mine");
    expect(await screen.findByText("맡은 할 일 중 진행 중인 것이 없어요.", undefined, { timeout: 4000 })).toBeInTheDocument();
  });
});
