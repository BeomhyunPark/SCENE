import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router";
import { http, HttpResponse } from "msw";
import { describe, expect, it, vi } from "vitest";
import { createQueryClient } from "../api/queryClient";
import { login } from "../api/session";
import type { TaskSuggester, TaskSuggestion, TaskSuggestionInput } from "../ai/taskSuggestions";
import { localEvent, localUsers } from "../mocks/fixtures/seed";
import { eventById, operatorRequests } from "../mocks/operatorStore";
import { suggestionStream, taskSuggestState } from "../mocks/handlers/taskSuggest";
import { server } from "../mocks/server";
import { EventTasks } from "./EventTasks";

const camp = {
  eventId: localEvent.eventId,
  name: "Local event",
  lifecycleStatus: "DRAFT",
  lifecycleVersion: 0,
  startDate: "2026-10-24",
  endDate: "2026-10-24",
  place: null,
  eventType: "CAMP",
};

function renderTasks(suggester?: TaskSuggester) {
  return render(
    <QueryClientProvider client={createQueryClient()}>
      <MemoryRouter initialEntries={[`/events/${localEvent.eventId}/tasks`]}>
        <Routes>
          <Route path="/events/:eventId/tasks" element={<EventTasks suggester={suggester} />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function spySuggester(items: TaskSuggestion[]): { suggester: TaskSuggester; inputs: TaskSuggestionInput[] } {
  const inputs: TaskSuggestionInput[] = [];
  return {
    inputs,
    suggester: {
      async suggestTasks(input) {
        inputs.push(input);
        return items;
      },
    },
  };
}

const sample: TaskSuggestion[] = [
  { suggestionId: "a", title: "차량 배차", checklist: ["출발 시각"], source: "TEMPLATE" },
  { suggestionId: "b", title: "회비 안내", checklist: ["금액"], source: "TEMPLATE" },
  { suggestionId: "c", title: "안내문 출력", checklist: ["출력"], source: "TEMPLATE" },
];

async function openPanel() {
  fireEvent.click(await screen.findByRole("button", { name: "추천 할 일 보기" }));
}

describe("task suggestions", () => {
  it("uses the server event type and hides the type chips", async () => {
    server.use(http.get("/api/v1/operator/events/:eventId", () => HttpResponse.json(camp)));
    await login({ userId: localUsers[0].userId });
    const spy = spySuggester(sample);
    renderTasks(spy.suggester);
    await openPanel();
    expect(await screen.findByRole("checkbox", { name: /차량 배차/ })).toBeInTheDocument();
    expect(spy.inputs[0]).toEqual({ eventType: "CAMP", durationBucket: "ONE_DAY" });
    expect(screen.queryByText("행사 유형을 고르면 더 맞는 추천을 볼 수 있어요.")).not.toBeInTheDocument();
  });

  it("shows type chips when the server type is empty and does not patch the event", async () => {
    const getItem = vi.spyOn(Storage.prototype, "getItem");
    // The seed event has dates (#907); this case is about an event with none.
    Object.assign(eventById(localEvent.eventId)!, { startDate: null, endDate: null });
    await login({ userId: localUsers[0].userId });
    const spy = spySuggester(sample);
    renderTasks(spy.suggester);
    await openPanel();
    expect(await screen.findByText("행사 유형을 고르면 더 맞는 추천을 볼 수 있어요.")).toBeInTheDocument();
    expect(spy.inputs[0]).toEqual({ eventType: null, durationBucket: "UNKNOWN" });
    fireEvent.click(screen.getByRole("button", { name: "수련회" }));
    await screen.findByRole("checkbox", { name: /차량 배차/ });
    expect(spy.inputs.at(-1)).toEqual({ eventType: "RETREAT", durationBucket: "UNKNOWN" });
    expect(operatorRequests.some((request) => request.method === "PATCH")).toBe(false);
    expect(getItem.mock.calls.some(([key]) => String(key).startsWith("scene-event-type"))).toBe(false);
    getItem.mockRestore();
  });

  it("can browse another type, starts with nothing selected, and skips titles that exist", async () => {
    await login({ userId: localUsers[0].userId });
    const spy = spySuggester(sample);
    renderTasks(spy.suggester);
    await openPanel();
    expect(await screen.findByRole("button", { name: "선택한 할 일 추가 (0)" })).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: /안내문 출력/ })).toBeDisabled();
    expect(screen.getByText("이미 있어요")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "다른 추천도 보기" }));
    fireEvent.click(within(screen.getByRole("group", { name: "다른 추천" })).getByRole("button", { name: "비전트립" }));
    await screen.findByRole("checkbox", { name: /차량 배차/ });
    expect(spy.inputs.at(-1)?.eventType).toBe("VISION_TRIP");
  });

  it("posts only the chosen titles", async () => {
    await login({ userId: localUsers[0].userId });
    renderTasks(spySuggester(sample).suggester);
    await openPanel();
    fireEvent.click(await screen.findByRole("checkbox", { name: /차량 배차/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /회비 안내/ }));
    fireEvent.click(screen.getByRole("button", { name: "선택한 할 일 추가 (2)" }));
    expect(await screen.findByText("할 일 2개를 추가했어요.")).toBeInTheDocument();
    const posts = operatorRequests.filter(
      (request) => request.method === "POST" && request.url.endsWith("/tasks"),
    );
    // The checklist goes with the task now (DEC-100); a template suggestion has no date.
    expect(posts.map((request) => request.body)).toEqual([
      { title: "차량 배차", checklist: ["출발 시각"] },
      { title: "회비 안내", checklist: ["금액"] },
    ]);
  });

  it("keeps a failed suggestion selected", async () => {
    server.use(
      http.post("/api/v1/operator/events/:eventId/tasks", async ({ request }) => {
        const body = (await request.json()) as { title?: string };
        if (body.title === "회비 안내") {
          return HttpResponse.json({ code: "UNEXPECTED", detail: "hidden" }, { status: 500 });
        }
        return HttpResponse.json(
          {
            taskId: crypto.randomUUID(),
            title: body.title,
            status: "TODO",
            version: 0,
            checklist: { done: 0, total: 0, items: [] },
            assignees: [],
            completedByUserId: null,
            completedByDisplayName: null,
            completedAt: null,
            actions: { canCheck: true, canComplete: true, canReopen: false, blockedReason: null },
            outcome: null,
          },
          { status: 201 },
        );
      }),
    );
    await login({ userId: localUsers[0].userId });
    renderTasks(spySuggester(sample).suggester);
    await openPanel();
    fireEvent.click(await screen.findByRole("checkbox", { name: /차량 배차/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /회비 안내/ }));
    fireEvent.click(screen.getByRole("button", { name: "선택한 할 일 추가 (2)" }));
    expect(await screen.findByText("1개는 추가하지 못했어요. 다시 시도해 주세요.")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /회비 안내/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /차량 배차/ })).not.toBeChecked();
  });

  it("keeps manual entry when the suggester fails", async () => {
    await login({ userId: localUsers[0].userId });
    renderTasks({
      suggestTasks() {
        return Promise.reject(new Error("down"));
      },
    });
    await openPanel();
    expect(await screen.findByText("추천을 불러오지 못했어요. 직접 추가해 주세요.")).toBeInTheDocument();
    // Manual entry stays one press away: "+ 업무 추가" opens the create drawer (#493).
    fireEvent.click(screen.getByRole("button", { name: "할 일 추가" }));
    expect(screen.getByRole("textbox", { name: "할 일 제목" })).toBeInTheDocument();
  });

  it("shows the failure copy when the suggester times out", async () => {
    await login({ userId: localUsers[0].userId });
    renderTasks({
      suggestTasks() {
        return new Promise(() => undefined);
      },
    });
    const open = await screen.findByRole("button", { name: "추천 할 일 보기" });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      fireEvent.click(open);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(3000);
      });
      expect(screen.getByText("추천을 불러오지 못했어요. 직접 추가해 주세요.")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
  it("keeps the loaded list after the timeout and across the create drawer (#521)", async () => {
    await login({ userId: localUsers[0].userId });
    renderTasks(spySuggester(sample).suggester);
    const open = await screen.findByRole("button", { name: "추천 할 일 보기" });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      fireEvent.click(open);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });
      fireEvent.click(screen.getByRole("checkbox", { name: /차량 배차/ }));
      // The 3-second limit must not turn an answered list into the failure copy.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(5000);
      });
    } finally {
      vi.useRealTimers();
    }
    expect(screen.queryByText("추천을 불러오지 못했어요. 직접 추가해 주세요.")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: /회비 안내/ }));
    fireEvent.click(await screen.findByRole("button", { name: "할 일 추가" }));
    fireEvent.click(screen.getByRole("button", { name: "닫기" }));
    expect(screen.queryByText("추천을 불러오지 못했어요. 직접 추가해 주세요.")).not.toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /차량 배차/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /회비 안내/ })).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "선택한 할 일 추가 (2)" }));
    expect(await screen.findByText("할 일 2개를 추가했어요.")).toBeInTheDocument();
  });
});

describe("AI에게 추천받기 (DEC-100)", () => {
  const aiAnswer = {
    suggestions: [
      { title: "숙소 예약 확인", checklist: ["인원 전달", "식사 시간"], dueDate: "2027-01-06" },
      { title: "안내문 출력", checklist: ["출력"], dueDate: null },
      { title: "구급약 챙기기", checklist: [], dueDate: null },
    ],
  };

  it("has no button when the server has no key", async () => {
    server.use(http.get("/api/v1/operator/task-suggest", () => HttpResponse.json({ available: false })));
    await login({ userId: localUsers[0].userId });
    renderTasks(spySuggester(sample).suggester);
    await openPanel();
    await screen.findByRole("checkbox", { name: /차량 배차/ });
    expect(screen.queryByRole("button", { name: "AI에게 추천받기" })).not.toBeInTheDocument();
  });

  it("fills the list with the answer and creates only the picked ones with checklist and date", async () => {
    server.use(http.post("/api/v1/operator/events/:eventId/task-suggest/stream", () => suggestionStream(aiAnswer.suggestions)));
    await login({ userId: localUsers[0].userId });
    renderTasks(spySuggester(sample).suggester);
    await openPanel();
    fireEvent.click(await screen.findByRole("button", { name: "AI에게 추천받기" }));
    expect(await screen.findByRole("checkbox", { name: /숙소 예약 확인/ })).not.toBeChecked();
    expect(screen.getByText(/1월 6일까지/)).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: /차량 배차/ })).not.toBeInTheDocument();
    // Existing titles are marked, not offered again.
    expect(screen.getByRole("checkbox", { name: /안내문 출력/ })).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", { name: /숙소 예약 확인/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /구급약 챙기기/ }));
    fireEvent.click(screen.getByRole("button", { name: "선택한 할 일 추가 (2)" }));
    expect(await screen.findByText("할 일 2개를 추가했어요.")).toBeInTheDocument();
    const posts = operatorRequests.filter(
      (request) => request.method === "POST" && request.url.endsWith("/tasks"),
    );
    expect(posts.map((request) => request.body)).toEqual([
      { title: "숙소 예약 확인", checklist: ["인원 전달", "식사 시간"], dueDate: "2027-01-06" },
      { title: "구급약 챙기기" },
    ]);
  });

  it("shows one line when asking fails or the day is used up, and keeps the template list", async () => {
    server.use(http.post("/api/v1/operator/events/:eventId/task-suggest/stream", () => HttpResponse.json({ code: "AI_FAILED" }, { status: 502 })));
    await login({ userId: localUsers[0].userId });
    renderTasks(spySuggester(sample).suggester);
    await openPanel();
    fireEvent.click(await screen.findByRole("button", { name: "AI에게 추천받기" }));
    expect(await screen.findByText("추천을 받지 못했어요. 직접 추가해 주세요.")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /차량 배차/ })).toBeInTheDocument();
    server.use(http.post("/api/v1/operator/events/:eventId/task-suggest/stream", () => HttpResponse.json({ code: "AI_DAILY_LIMIT" }, { status: 429 })));
    fireEvent.click(screen.getByRole("button", { name: "AI에게 추천받기" }));
    expect(await screen.findByText("오늘은 더 추천받을 수 없어요.")).toBeInTheDocument();
  });

  it("keeps the tasks that came when the answer stops midway (#1363)", async () => {
    taskSuggestState.mode = "cut";
    try {
      await login({ userId: localUsers[0].userId });
      renderTasks(spySuggester(sample).suggester);
      await openPanel();
      fireEvent.click(await screen.findByRole("button", { name: "AI에게 추천받기" }));
      expect(await screen.findByText("추천을 다 받지 못했어요.")).toBeInTheDocument();
      expect(screen.getByRole("checkbox", { name: /숙소·식당 예약 확인/ })).toBeEnabled();
      expect(screen.queryByRole("checkbox", { name: /안내문 출력/ })).not.toBeInTheDocument();
    } finally {
      taskSuggestState.mode = "ok";
    }
  });

  it("picks the whole dated plan when the event has no task yet (DEC-127)", async () => {
    server.use(
      http.get("/api/v1/operator/events/:eventId", () => HttpResponse.json({ ...camp, startDate: "2099-08-20", endDate: "2099-08-21" })),
      http.get("/api/v1/operator/events/:eventId/tasks", () =>
        HttpResponse.json({ items: [], page: { number: 0, size: 50, totalItems: 0, totalPages: 0 } }),
      ),
    );
    await login({ userId: localUsers[0].userId });
    renderTasks(
      spySuggester([
        { suggestionId: "p", title: "장소 확정", checklist: ["예약하기"], source: "TEMPLATE", daysBefore: 60 },
        { suggestionId: "q", title: "전날 점검", checklist: ["명단 인쇄"], source: "TEMPLATE", daysBefore: 1 },
      ]).suggester,
    );
    expect(await screen.findByRole("checkbox", { name: /장소 확정/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /전날 점검/ })).toBeChecked();
    expect(screen.getByText(/6월 21일쯤/)).toBeInTheDocument();
    expect(screen.getByText(/8월 19일쯤/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "선택한 할 일 추가 (2)" })).toBeEnabled();
  });
});
