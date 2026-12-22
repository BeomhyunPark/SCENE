import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "../api/queryClient";
import { login } from "../api/session";
import { starredFirst } from "../api/tasks";
import { localEvent, localUsers } from "../mocks/fixtures/seed";
import { operatorRequests } from "../mocks/operatorStore";
import { createTask as createStoreTask, patchTask as patchStoreTask } from "../mocks/taskStore";
import { EventTasks } from "./EventTasks";
import { TaskDetail } from "./TaskDetail";

/** 업무 중요 표시(별표, #1138): 만들기·목록·상세는 같은 별 버튼, 달력은 작은 별. */

const owner = localUsers[0].userId;
const staff = localUsers[2].userId;

function renderAt(path: string) {
  return render(
    <QueryClientProvider client={createQueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/events/:eventId/tasks" element={<EventTasks />} />
          <Route path="/events/:eventId/tasks/:taskId" element={<TaskDetail />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function add(title: string, body: Record<string, unknown> = {}): string {
  const created = createStoreTask(localEvent.eventId, owner, { title, ...body });
  if (!("taskId" in created)) throw new Error("seed failed");
  return created.taskId;
}

function listedTitles(): string[] {
  return screen
    .getAllByRole("link")
    .map((link) => link.querySelector(".event-tasks__title")?.textContent ?? "")
    .filter(Boolean);
}

function patches() {
  return operatorRequests.filter((request) => request.method === "PATCH" && request.url.includes("/tasks/"));
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("starredFirst", () => {
  it("puts starred tasks first and keeps each part in its order", () => {
    const tasks = [
      { id: "a", starred: false },
      { id: "b", starred: true },
      { id: "c", starred: false },
      { id: "d", starred: true },
    ];
    expect(starredFirst(tasks).map((task) => task.id)).toEqual(["b", "d", "a", "c"]);
  });
});

describe("할 일 목록의 별표", () => {
  it("lists starred tasks first in date order, and the star button toggles one in place", async () => {
    add("버스 예약", { dueDate: "2027-01-08" });
    add("숙소 계약", { dueDate: "2027-01-12", starred: true });
    add("명찰 출력", { dueDate: "2027-01-10" });
    await login({ userId: owner });
    renderAt(`/events/${localEvent.eventId}/tasks?view=list`);
    await screen.findByRole("link", { name: /숙소 계약/ }, { timeout: 4000 });

    const titles = listedTitles();
    expect(titles[0]).toBe("숙소 계약");
    expect(titles.indexOf("버스 예약")).toBeLessThan(titles.indexOf("명찰 출력"));

    const bus = screen.getByRole("button", { name: "버스 예약 중요 표시" });
    expect(bus).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "숙소 계약 중요 표시" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(bus);
    await waitFor(() => expect(screen.getByRole("button", { name: "버스 예약 중요 표시" })).toHaveAttribute("aria-pressed", "true"));
    expect(patches().at(-1)?.body).toEqual({ starred: true });
    // Both starred now: the earlier date goes first among them.
    await waitFor(() => expect(listedTitles().slice(0, 2)).toEqual(["버스 예약", "숙소 계약"]));
  });

  it("lifts starred tasks inside 날짜 없는 할 일 too", async () => {
    add("현수막 시안");
    add("보험 가입", { starred: true });
    await login({ userId: owner });
    renderAt(`/events/${localEvent.eventId}/tasks`);
    const undated = await screen.findByRole("region", { name: "날짜 없는 할 일" }, { timeout: 4000 });
    const titles = within(undated)
      .getAllByRole("link")
      .map((link) => link.querySelector(".event-tasks__title")?.textContent);
    expect(titles[0]).toBe("보험 가입");
  });

  it("shows only a star on starred tasks to an operator who cannot edit tasks", async () => {
    add("숙소 계약", { dueDate: "2027-01-12", starred: true });
    add("버스 예약", { dueDate: "2027-01-08" });
    await login({ userId: staff });
    renderAt(`/events/${localEvent.eventId}/tasks?view=list`);
    await screen.findByRole("link", { name: /숙소 계약/ }, { timeout: 4000 });
    expect(screen.queryByRole("button", { name: /중요 표시/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole("img", { name: "중요" })).toHaveLength(1);
    expect(listedTitles()[0]).toBe("숙소 계약");
  });

  it("locks the star of a cancelled task", async () => {
    const cancelled = add("취소된 일", { dueDate: "2027-01-08" });
    patchStoreTask(localEvent.eventId, cancelled, owner, { status: "CANCELLED" });
    await login({ userId: owner });
    renderAt(`/events/${localEvent.eventId}/tasks?view=list`);
    expect(await screen.findByRole("button", { name: "취소된 일 중요 표시" }, { timeout: 4000 })).toBeDisabled();
  });
});

describe("만들기와 상세의 별표", () => {
  it("turns the star on in the create drawer with the same button and sends it", async () => {
    await login({ userId: owner });
    renderAt(`/events/${localEvent.eventId}/tasks?view=list`);
    fireEvent.click(await screen.findByRole("button", { name: "할 일 추가" }, { timeout: 4000 }));
    const drawer = screen.getByRole("dialog", { name: "새 할 일 만들기" });
    fireEvent.change(within(drawer).getByRole("textbox", { name: "할 일 제목" }), { target: { value: "숙소 계약" } });
    const star = within(drawer).getByRole("button", { name: "중요 표시" });
    expect(star).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(star);
    expect(star).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(within(drawer).getByRole("button", { name: "할 일 만들기" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "새 할 일 만들기" })).not.toBeInTheDocument());
    const created = operatorRequests.filter((request) => request.method === "POST" && request.url.endsWith("/tasks")).at(-1);
    expect(created?.body).toEqual({ title: "숙소 계약", starred: true });
    expect(await screen.findByRole("button", { name: "숙소 계약 중요 표시" })).toHaveAttribute("aria-pressed", "true");
  });

  it("toggles the star on the detail and keeps the version", async () => {
    const taskId = add("버스 예약");
    await login({ userId: owner });
    renderAt(`/events/${localEvent.eventId}/tasks/${taskId}`);
    const star = await screen.findByRole("button", { name: "중요 표시" }, { timeout: 4000 });
    expect(star).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(star);
    await waitFor(() => expect(screen.getByRole("button", { name: "중요 표시" })).toHaveAttribute("aria-pressed", "true"));
    expect(patches().at(-1)?.body).toEqual({ starred: true });
    fireEvent.click(screen.getByRole("button", { name: "중요 표시" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "중요 표시" })).toHaveAttribute("aria-pressed", "false"));
    expect(patches().at(-1)?.body).toEqual({ starred: false });
  });

  it("shows the star without a button on the detail to a reader", async () => {
    const taskId = add("숙소 계약", { starred: true });
    await login({ userId: staff });
    renderAt(`/events/${localEvent.eventId}/tasks/${taskId}`);
    expect(await screen.findByRole("img", { name: "중요" }, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "중요 표시" })).not.toBeInTheDocument();
  });
});

describe("달력의 별표", () => {
  it("marks a starred bar with a small star and keeps the day order", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-05T03:00:00Z"));
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("min-width"), media: query, addEventListener() {}, removeEventListener() {} }));
    try {
      add("버스 예약", { dueDate: "2027-01-12", dueTime: "09:00" });
      add("숙소 계약", { dueDate: "2027-01-12", dueTime: "15:00", starred: true });
      await login({ userId: owner });
      renderAt(`/events/${localEvent.eventId}/tasks`);
      const grid = await screen.findByRole("grid", { name: "2027년 1월" }, { timeout: 4000 });
      const cell = within(grid).getByRole("gridcell", { name: /^1월 12일 .* 할 일 2개$/ });
      const bars = within(cell).getAllByRole("button");
      expect(bars.map((bar) => bar.textContent)).toEqual(["09:00버스 예약", "15:00숙소 계약"]);
      expect(within(bars[1]).getByRole("img", { name: "중요" })).toBeInTheDocument();
      expect(within(bars[0]).queryByRole("img", { name: "중요" })).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("목업 서버의 starred", () => {
  it("refuses a star that is not a boolean, like the server", () => {
    expect(createStoreTask(localEvent.eventId, owner, { title: "a", starred: "true" })).toMatchObject({
      status: 400,
      errors: [{ field: "starred" }],
    });
    const taskId = add("b");
    expect(patchStoreTask(localEvent.eventId, taskId, owner, { starred: null })).toMatchObject({
      status: 400,
      errors: [{ field: "starred" }],
    });
  });
});
