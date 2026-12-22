import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { createQueryClient } from "../api/queryClient";
import { login } from "../api/session";
import { localEvent, localUsers } from "../mocks/fixtures/seed";
import { operatorRequests } from "../mocks/operatorStore";
import { createTask as createStoreTask } from "../mocks/taskStore";
import { server } from "../mocks/server";
import { EventList } from "./EventList";
import { TaskDetail } from "./TaskDetail";

const taskId = "00000000-0000-4000-8000-000000000040";

function renderDetail(id: string = taskId) {
  return render(
    <QueryClientProvider client={createQueryClient()}>
      <MemoryRouter initialEntries={[`/events/${localEvent.eventId}/tasks/${id}`]}>
        <Routes>
          <Route path="/events/:eventId/tasks/:taskId" element={<TaskDetail />} />
          <Route path="/events/:eventId/tasks" element={<p>할 일 목록</p>} />
          <Route path="/events" element={<EventList />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function progress(overrides: Record<string, unknown>) {
  return {
    taskId,
    status: "TODO",
    version: 1,
    checklist: { done: 2, total: 2, items: [] },
    assignees: [],
    completedByUserId: null,
    completedByDisplayName: null,
    completedAt: null,
    actions: { canCheck: true, canComplete: true, canReopen: false, blockedReason: null },
    outcome: null,
    ...overrides,
  };
}

function problem(status: number, code: string, extra: Record<string, unknown> = {}) {
  return HttpResponse.json(
    { type: "about:blank", title: code, status, detail: "hidden", code, ...extra },
    { status, headers: { "Content-Type": "application/problem+json" } },
  );
}

async function enableComplete() {
  fireEvent.click(await screen.findByRole("checkbox", { name: "출력" }));
  expect(await screen.findByRole("button", { name: "할 일 완료" })).toBeEnabled();
  // Only the action that can be used now is shown (#483): 다시 진행 waits until the task is done.
  expect(screen.queryByRole("button", { name: "다시 진행" })).not.toBeInTheDocument();
}

/** The title saves on its own when the field is left (#493, Figma P07-D01 has no save button). */
async function renameTo(value: string) {
  const input = await screen.findByRole("textbox", { name: "할 일 제목" });
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
  return input;
}

describe("task detail description", () => {
  it("saves the description when the field is left and clears it when emptied", async () => {
    await login({ userId: localUsers[0].userId });
    renderDetail();
    const box = await screen.findByRole("textbox", { name: "내용" });
    expect(box).toHaveValue("");
    fireEvent.change(box, { target: { value: "  첫 줄\n둘째 줄  " } });
    fireEvent.blur(box);
    await waitFor(() => {
      const saved = operatorRequests.filter((request) => request.method === "PATCH");
      expect(saved.at(-1)?.body).toEqual({ description: "첫 줄\n둘째 줄" });
    });
    await waitFor(() => expect(screen.getByRole("textbox", { name: "내용" })).toHaveValue("첫 줄\n둘째 줄"));
    fireEvent.change(screen.getByRole("textbox", { name: "내용" }), { target: { value: "" } });
    fireEvent.blur(screen.getByRole("textbox", { name: "내용" }));
    await waitFor(() => {
      const saved = operatorRequests.filter((request) => request.method === "PATCH");
      expect(saved.at(-1)?.body).toEqual({ description: null });
    });
  });

  it("does not save an unchanged description", async () => {
    await login({ userId: localUsers[0].userId });
    renderDetail();
    const box = await screen.findByRole("textbox", { name: "내용" });
    const before = operatorRequests.filter((request) => request.method === "PATCH").length;
    fireEvent.focus(box);
    fireEvent.blur(box);
    expect(operatorRequests.filter((request) => request.method === "PATCH")).toHaveLength(before);
  });
});

describe("task detail", () => {
  it("sets the primary assignee, then adds and removes secondaries one chip at a time (#834)", async () => {
    await login({ userId: localUsers[0].userId });
    renderDetail();
    const select = await screen.findByRole("combobox", { name: "주 담당자" });
    expect(screen.queryByRole("group", { name: "부담당자" })).not.toBeInTheDocument();
    fireEvent.click(select);
    fireEvent.click(await screen.findByRole("option", { name: "Local manager" }));
    const group = await screen.findByRole("group", { name: "부담당자" });
    fireEvent.click(await within(group).findByRole("button", { name: "Local staff" }));
    await waitFor(() => expect(within(group).getByRole("button", { name: "Local staff" })).toHaveAttribute("aria-pressed", "true"));
    const patches = operatorRequests.filter((request) => request.method === "PATCH" && request.url.endsWith(taskId));
    expect(patches.at(-2)?.body).toEqual({ primaryAssigneeUserId: localUsers[1].userId });
    expect(patches.at(-1)?.body).toEqual({ secondaryAssigneeUserIds: [localUsers[2].userId] });
    fireEvent.click(within(group).getByRole("button", { name: "Local staff" }));
    await waitFor(() => expect(within(group).getByRole("button", { name: "Local staff" })).toHaveAttribute("aria-pressed", "false"));
    expect(operatorRequests.filter((request) => request.method === "PATCH").at(-1)?.body).toEqual({ secondaryAssigneeUserIds: [] });
  });

  it("treats already done as a quiet success", async () => {
    server.use(
      http.post("/api/v1/operator/events/:eventId/tasks/:taskId/complete", () =>
        HttpResponse.json(progress({ status: "DONE", outcome: "ALREADY_DONE", actions: { canCheck: false, canComplete: false, canReopen: true, blockedReason: "TASK_DONE" } })),
      ),
    );
    await login({ userId: localUsers[0].userId });
    renderDetail();
    await enableComplete();
    fireEvent.click(screen.getByRole("button", { name: "할 일 완료" }));
    expect(await screen.findByRole("status")).toHaveTextContent("이미 끝난 할 일이에요.");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("replaces the detail when the version conflicts", async () => {
    server.use(
      http.post("/api/v1/operator/events/:eventId/tasks/:taskId/complete", () =>
        problem(409, "TASK_VERSION_CONFLICT", {
          task: progress({ status: "DOING", version: 4, actions: { canCheck: true, canComplete: false, canReopen: false, blockedReason: "CHECKLIST_INCOMPLETE" } }),
        }),
      ),
    );
    await login({ userId: localUsers[0].userId });
    renderDetail();
    await enableComplete();
    fireEvent.click(screen.getByRole("button", { name: "할 일 완료" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("다른 사람이 먼저 이 할 일을 바꿨어요");
    expect(screen.getByText("진행 중")).toBeInTheDocument();
    expect(screen.queryByText("hidden")).not.toBeInTheDocument();
  });

  it("reports an incomplete checklist from the server", async () => {
    server.use(
      http.post("/api/v1/operator/events/:eventId/tasks/:taskId/complete", () =>
        problem(409, "INVALID_TASK_STATE", { reason: "CHECKLIST_INCOMPLETE", task: progress({ status: "DOING" }) }),
      ),
    );
    await login({ userId: localUsers[0].userId });
    renderDetail();
    await enableComplete();
    fireEvent.click(screen.getByRole("button", { name: "할 일 완료" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("체크 항목을 모두 확인해야 완료할 수 있어요.");
    expect(screen.queryByText("hidden")).not.toBeInTheDocument();
  });

  it("reports a cancelled task", async () => {
    server.use(
      http.post("/api/v1/operator/events/:eventId/tasks/:taskId/complete", () =>
        problem(409, "INVALID_TASK_STATE", { reason: "TASK_CANCELLED", task: progress({ status: "CANCELLED" }) }),
      ),
    );
    await login({ userId: localUsers[0].userId });
    renderDetail();
    await enableComplete();
    fireEvent.click(screen.getByRole("button", { name: "할 일 완료" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("취소된 할 일이에요.");
  });

  it("reports a finished task that still needs reopen", async () => {
    server.use(
      http.post("/api/v1/operator/events/:eventId/tasks/:taskId/reopen", () =>
        problem(409, "INVALID_TASK_STATE", { reason: "TASK_DONE", task: progress({ status: "DONE" }) }),
      ),
    );
    await login({ userId: localUsers[0].userId });
    renderDetail();
    await enableComplete();
    fireEvent.click(screen.getByRole("button", { name: "할 일 완료" }));
    expect(await screen.findByText("완료")).toBeInTheDocument();
    const reopen = await screen.findByRole("button", { name: "다시 진행" });
    expect(screen.queryByRole("button", { name: "할 일 완료" })).not.toBeInTheDocument();
    fireEvent.click(reopen);
    expect(await screen.findByRole("alert")).toHaveTextContent("끝난 할 일이에요. 다시 진행으로 돌리면 바꿀 수 있어요.");
  });

  it("says the task is missing and offers the list", async () => {
    server.use(
      http.get("/api/v1/operator/events/:eventId/tasks/:taskId", () => problem(404, "RESOURCE_NOT_FOUND")),
    );
    await login({ userId: localUsers[0].userId });
    renderDetail();
    expect(await screen.findByText("할 일을 찾을 수 없어요.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: "할 일 목록" }));
    expect(await screen.findByText("할 일 목록")).toBeInTheDocument();
  });

  it("reloads the detail when the write is forbidden", async () => {
    server.use(
      http.patch("/api/v1/operator/events/:eventId/tasks/:taskId", () => problem(403, "FORBIDDEN")),
    );
    await login({ userId: localUsers[0].userId });
    renderDetail();
    await renameTo("다른 제목");
    expect(await screen.findByRole("alert")).toHaveTextContent("이 할 일을 바꿀 권한이 없어요.");
    expect(screen.getByRole("heading", { name: "할 일" })).toBeInTheDocument();
  });

  it("leaves the event when membership is gone", async () => {
    server.use(
      http.patch("/api/v1/operator/events/:eventId/tasks/:taskId", () => problem(403, "NOT_A_MEMBER")),
    );
    await login({ userId: localUsers[0].userId });
    renderDetail();
    await renameTo("다른 제목");
    expect(await screen.findByRole("heading", { level: 1, name: "행사" })).toBeInTheDocument();
  });

  it("becomes read only when the event is archived", async () => {
    server.use(
      http.post("/api/v1/operator/events/:eventId/tasks/:taskId/complete", () =>
        problem(409, "EVENT_ARCHIVED", { eventStatus: "ARCHIVED", task: progress({ status: "TODO" }) }),
      ),
    );
    await login({ userId: localUsers[0].userId });
    renderDetail();
    await enableComplete();
    fireEvent.click(screen.getByRole("button", { name: "할 일 완료" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("보관한 행사는 바꿀 수 없어요.");
    expect(screen.queryByRole("button", { name: "할 일 삭제" })).not.toBeInTheDocument();
  });

  it("keeps a cancelled task read only, with delete only (#695)", async () => {
    await login({ userId: localUsers[0].userId });
    renderDetail();
    fireEvent.click(await screen.findByRole("button", { name: "할 일 취소" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "할 일 취소" }));
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "할 일 제목" })).not.toBeInTheDocument());
    expect(screen.queryByRole("button", { name: "할 일 취소" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("시작일")).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "주 담당자" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "할 일 삭제" })).toBeInTheDocument();
  });

  it("hides the complete button on a cancelled task, which can never be completed (#770)", async () => {
    await login({ userId: localUsers[0].userId });
    renderDetail();
    expect(await screen.findByRole("button", { name: "할 일 완료" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "할 일 취소" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "할 일 취소" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "할 일 완료" })).not.toBeInTheDocument());
    expect(screen.queryByRole("button", { name: "다시 진행" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "할 일 삭제" })).toBeInTheDocument();
  });

  it("points a title error at the field", async () => {
    server.use(
      http.patch("/api/v1/operator/events/:eventId/tasks/:taskId", () =>
        problem(400, "VALIDATION_FAILED", { errors: [{ field: "title" }] }),
      ),
    );
    await login({ userId: localUsers[0].userId });
    renderDetail();
    await renameTo("바꾼 제목");
    expect(await screen.findByRole("alert")).toHaveTextContent("제목을 확인해 주세요.");
    expect(screen.queryByText("hidden")).not.toBeInTheDocument();
  });

  it("keeps the form when the network fails", async () => {
    server.use(http.patch("/api/v1/operator/events/:eventId/tasks/:taskId", () => HttpResponse.error()));
    await login({ userId: localUsers[0].userId });
    renderDetail();
    const input = await renameTo("바꾼 제목");
    expect(await screen.findByRole("alert")).toHaveTextContent("저장하지 못했어요. 다시 시도해 주세요.");
    expect(input).toHaveValue("바꾼 제목");
  });

  it("saves a changed title on Enter and leaves an unchanged one alone", async () => {
    await login({ userId: localUsers[0].userId });
    renderDetail();
    const input = await screen.findByRole("textbox", { name: "할 일 제목" });
    fireEvent.blur(input);
    expect(operatorRequests.some((request) => request.method === "PATCH")).toBe(false);
    fireEvent.change(input, { target: { value: "안내문 인쇄" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(operatorRequests.find((request) => request.method === "PATCH")?.body).toEqual({ title: "안내문 인쇄" }));
    expect(screen.queryByRole("button", { name: /저장/ })).not.toBeInTheDocument();
  });

  it("hides the 종일 check in the read-only period of a Staff account", async () => {
    const created = createStoreTask(localEvent.eventId, localUsers[0].userId, {
      title: "시각 있는 할 일",
      startDate: "2027-01-10",
      dueDate: "2027-01-15",
      startTime: "09:00",
      dueTime: "18:00",
    });
    if ("status" in created && "code" in created) throw new Error("seed task not created");
    await login({ userId: localUsers[2].userId });
    renderDetail((created as { taskId: string }).taskId);
    expect(await screen.findByText("1/10 09:00–1/15 18:00")).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: "종일" })).not.toBeInTheDocument();
  });

  it("saves a picked time right away, and offers a time only with its date (#833)", async () => {
    await login({ userId: localUsers[0].userId });
    renderDetail();
    const due = await screen.findByLabelText("마감일");
    expect(screen.queryByRole("combobox", { name: "마감 시각" })).not.toBeInTheDocument();
    fireEvent.change(due, { target: { value: "2027-01-13" } });
    fireEvent.blur(due, { relatedTarget: null });
    expect(await screen.findByRole("status")).toHaveTextContent("기간을 저장했어요.");
    // 종일을 끄면 시각 칸이 나오고 바로 저장된다. 켜면 시각을 지운다.
    expect(screen.getByRole("checkbox", { name: "종일" })).toBeChecked();
    expect(screen.queryByRole("combobox", { name: "마감 시각" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: "종일" }));
    await waitFor(() => expect(operatorRequests.filter((request) => request.method === "PATCH").at(-1)?.body).toEqual({ startDate: null, dueDate: "2027-01-13", dueTime: "10:00" }));
    fireEvent.click(await screen.findByRole("combobox", { name: "마감 시각" }));
    fireEvent.click(screen.getByRole("option", { name: "오후 2:00" }));
    await waitFor(() => expect(operatorRequests.filter((request) => request.method === "PATCH").at(-1)?.body).toEqual({ startDate: null, dueDate: "2027-01-13", dueTime: "14:00" }));
    await waitFor(() => expect(screen.getByRole("combobox", { name: "마감 시각" })).toHaveTextContent("오후 2:00"));
    // 시각이 있는 업무는 종일이 꺼져 있고, 다시 켜면 시각을 지운다 (시각이 null이면 종일).
    expect(screen.getByRole("checkbox", { name: "종일" })).not.toBeChecked();
    fireEvent.click(screen.getByRole("checkbox", { name: "종일" }));
    await waitFor(() => expect(operatorRequests.filter((request) => request.method === "PATCH").at(-1)?.body).toEqual({ startDate: null, dueDate: "2027-01-13", dueTime: null }));
    await waitFor(() => expect(screen.queryByRole("combobox", { name: "마감 시각" })).not.toBeInTheDocument());
    expect(screen.getByRole("checkbox", { name: "종일" })).toBeChecked();
  });

  it("saves the period when both date fields are left, and waits for a due date after a start", async () => {
    await login({ userId: localUsers[0].userId });
    renderDetail();
    const start = await screen.findByLabelText("시작일");
    const due = screen.getByLabelText("마감일");
    fireEvent.change(start, { target: { value: "2027-01-11" } });
    fireEvent.blur(start, { relatedTarget: due });
    expect(operatorRequests.some((request) => request.method === "PATCH")).toBe(false);
    fireEvent.blur(due, { relatedTarget: null });
    expect(screen.getByRole("alert")).toHaveTextContent("마감일을 확인해 주세요.");
    expect(operatorRequests.some((request) => request.method === "PATCH")).toBe(false);
    fireEvent.change(due, { target: { value: "2027-01-13" } });
    fireEvent.blur(due, { relatedTarget: null });
    expect(await screen.findByRole("status")).toHaveTextContent("기간을 저장했어요.");
    expect(operatorRequests.find((request) => request.method === "PATCH")?.body).toEqual({ startDate: "2027-01-11", dueDate: "2027-01-13" });
  });

  it("applies a no-change check without an alert", async () => {
    server.use(
      http.put("/api/v1/operator/events/:eventId/tasks/:taskId/items/:itemId", () =>
        HttpResponse.json(
          progress({
            version: 1,
            outcome: "NO_CHANGE",
            checklist: {
              done: 1,
              total: 2,
              items: [
                {
                  itemId: "00000000-0000-4000-8000-000000000041",
                  label: "출력",
                  position: 0,
                  checked: false,
                  checkedByUserId: null,
                  checkedByDisplayName: null,
                  checkedAt: null,
                },
                {
                  itemId: "00000000-0000-4000-8000-000000000042",
                  label: "배포",
                  position: 1,
                  checked: true,
                  checkedByUserId: localUsers[0].userId,
                  checkedByDisplayName: "Local owner",
                  checkedAt: "2026-10-16T00:00:00Z",
                },
              ],
            },
          }),
        ),
      ),
    );
    await login({ userId: localUsers[0].userId });
    renderDetail();
    fireEvent.click(await screen.findByRole("checkbox", { name: "배포" }));
    await waitFor(() => expect(screen.getByRole("checkbox", { name: "배포" })).toBeChecked());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("task detail checklist editing (#1000)", () => {
  function itemRequests(method: string) {
    return operatorRequests.filter((request) => request.method === method && request.url.includes("/items"));
  }

  it("adds items with Enter, keeps the field for the next one, and leaves on Escape", async () => {
    await login({ userId: localUsers[0].userId });
    renderDetail();
    expect(await screen.findByText("1/2 완료")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "항목 추가" }));
    const field = screen.getByRole("textbox", { name: "새 체크리스트 항목" });
    expect(field).toHaveFocus();
    fireEvent.change(field, { target: { value: "  현수막 " } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(await screen.findByRole("checkbox", { name: "현수막" })).not.toBeChecked();
    expect(screen.getByText("1/3 완료")).toBeInTheDocument();
    expect(itemRequests("POST").at(-1)?.body).toEqual({ label: "현수막" });
    const next = screen.getByRole("textbox", { name: "새 체크리스트 항목" });
    expect(next).toHaveValue("");
    fireEvent.keyDown(next, { key: "Escape" });
    expect(screen.queryByRole("textbox", { name: "새 체크리스트 항목" })).not.toBeInTheDocument();
    expect(itemRequests("POST")).toHaveLength(1);
  });

  it("renames an item from its menu and deletes another", async () => {
    await login({ userId: localUsers[0].userId });
    renderDetail();
    fireEvent.click(await screen.findByRole("button", { name: "출력 메뉴" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "이름 바꾸기" }));
    const name = screen.getByRole("textbox", { name: "출력 이름" });
    fireEvent.change(name, { target: { value: "안내문 출력" } });
    fireEvent.keyDown(name, { key: "Enter" });
    expect(await screen.findByRole("checkbox", { name: "안내문 출력" })).toBeInTheDocument();
    expect(itemRequests("PATCH").at(-1)?.body).toEqual({ label: "안내문 출력" });

    fireEvent.click(screen.getByRole("button", { name: "배포 메뉴" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "삭제" }));
    await waitFor(() => expect(screen.queryByRole("checkbox", { name: "배포" })).not.toBeInTheDocument());
    expect(screen.getByText("0/1 완료")).toBeInTheDocument();
    expect(itemRequests("DELETE")).toHaveLength(1);
  });

  it("does not save an unchanged or emptied name", async () => {
    await login({ userId: localUsers[0].userId });
    renderDetail();
    fireEvent.click(await screen.findByRole("button", { name: "출력 메뉴" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "이름 바꾸기" }));
    fireEvent.change(screen.getByRole("textbox", { name: "출력 이름" }), { target: { value: "  " } });
    fireEvent.blur(screen.getByRole("textbox", { name: "출력 이름" }));
    expect(await screen.findByRole("checkbox", { name: "출력" })).toBeInTheDocument();
    expect(itemRequests("PATCH")).toHaveLength(0);
  });

  it("lets an assignee without TASK_WRITE edit items, but not the title (#999)", async () => {
    // localUsers[2] is STAFF, which has no TASK_WRITE by default.
    const staff = localUsers[2].userId;
    server.use(
      http.get("/api/v1/operator/events/:eventId/tasks/:taskId", () =>
        HttpResponse.json({
          ...progress({
            checklist: {
              done: 0,
              total: 1,
              items: [{ itemId: "00000000-0000-4000-8000-000000000041", label: "출력", position: 0, checked: false, checkedByUserId: null, checkedByDisplayName: null, checkedAt: null }],
            },
            actions: { canCheck: true, canComplete: false, canReopen: false, blockedReason: "CHECKLIST_INCOMPLETE" },
          }),
          title: "안내문 출력",
          description: null,
          startDate: null,
          dueDate: null,
          startTime: null,
          dueTime: null,
          assignees: [{ userId: staff, displayName: localUsers[2].displayName, primary: true }],
        }),
      ),
    );
    await login({ userId: staff });
    renderDetail();
    expect(await screen.findByRole("button", { name: "항목 추가" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "출력 메뉴" })).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "할 일 제목" })).not.toBeInTheDocument();
  });

  it("locks the items of a done task until it is reopened", async () => {
    await login({ userId: localUsers[0].userId });
    renderDetail();
    await enableComplete();
    expect(screen.getByRole("button", { name: "항목 추가" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "할 일 완료" }));
    expect(await screen.findByRole("button", { name: "다시 진행" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "항목 추가" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "출력 메뉴" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "다시 진행" }));
    expect(await screen.findByRole("button", { name: "항목 추가" })).toBeInTheDocument();
  });

  it("reports a full checklist from the server", async () => {
    server.use(
      http.post("/api/v1/operator/events/:eventId/tasks/:taskId/items", () =>
        problem(400, "VALIDATION_FAILED", { errors: [{ field: "checklist" }] }),
      ),
    );
    await login({ userId: localUsers[0].userId });
    renderDetail();
    fireEvent.click(await screen.findByRole("button", { name: "항목 추가" }));
    const field = screen.getByRole("textbox", { name: "새 체크리스트 항목" });
    fireEvent.change(field, { target: { value: "하나 더" } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(await screen.findByRole("alert")).toHaveTextContent("체크리스트는 20개까지 넣을 수 있어요.");
  });
});

describe("task detail AI checklist suggestion (#1072)", () => {
  it("adds only the picked suggestions, after saving a description still being typed", async () => {
    await login({ userId: localUsers[0].userId });
    renderDetail();
    const box = await screen.findByRole("textbox", { name: "내용" });
    fireEvent.change(box, { target: { value: "현수막 2장, 교회 앞" } });
    fireEvent.click(await screen.findByRole("button", { name: "AI로 체크리스트 추천" }));
    const group = await screen.findByRole("group", { name: "추천 항목" });
    const order = operatorRequests
      .filter((request) => request.method === "PATCH" || request.url.endsWith("/checklist-suggest"))
      .map((request) => request.method);
    expect(order).toEqual(["PATCH"]);
    expect(within(group).getAllByRole("checkbox")).toHaveLength(5);
    fireEvent.click(within(group).getByRole("checkbox", { name: "업체 견적 받기" }));
    fireEvent.click(within(group).getByRole("button", { name: "선택한 항목 추가 (4)" }));
    expect(await screen.findByRole("checkbox", { name: "받은 물품 확인하기" })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("group", { name: "추천 항목" })).not.toBeInTheDocument());
    expect(screen.queryByRole("checkbox", { name: "업체 견적 받기" })).not.toBeInTheDocument();
    const added = operatorRequests.filter((request) => request.method === "POST" && request.url.endsWith("/items"));
    expect(added.map((request) => request.body)).toEqual([
      { label: "필요한 수량 정하기" },
      { label: "담당자와 일정 확인" },
      { label: "결제 방법 확인" },
      { label: "받은 물품 확인하기" },
    ]);
    expect(screen.getByText("1/6 완료")).toBeInTheDocument();
  });

  it("says when there is nothing more to add and closes", async () => {
    server.use(
      http.post("/api/v1/operator/events/:eventId/tasks/:taskId/checklist-suggest", () => HttpResponse.json({ items: [] })),
    );
    await login({ userId: localUsers[0].userId });
    renderDetail();
    fireEvent.click(await screen.findByRole("button", { name: "AI로 체크리스트 추천" }));
    expect(await screen.findByText("더 추천할 항목이 없어요.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /선택한 항목 추가/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "닫기" }));
    expect(screen.getByRole("button", { name: "AI로 체크리스트 추천" })).toBeInTheDocument();
  });

  it("shows the space's AI credits under the button (#857)", async () => {
    await login({ userId: localUsers[0].userId });
    renderDetail();
    expect(await screen.findByRole("button", { name: "AI로 체크리스트 추천" })).toBeInTheDocument();
    expect(await screen.findByText(/이번 달 AI 크레딧 .+ 남음/)).toBeInTheDocument();
  });

  it("keeps the checklist as it is when the AI fails or the day is used up", async () => {
    server.use(http.post("/api/v1/operator/events/:eventId/tasks/:taskId/checklist-suggest", () => problem(502, "AI_FAILED")));
    await login({ userId: localUsers[0].userId });
    renderDetail();
    fireEvent.click(await screen.findByRole("button", { name: "AI로 체크리스트 추천" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("추천을 받지 못했어요. 직접 추가해 주세요.");
    server.use(http.post("/api/v1/operator/events/:eventId/tasks/:taskId/checklist-suggest", () => problem(429, "AI_DAILY_LIMIT")));
    fireEvent.click(screen.getByRole("button", { name: "AI로 체크리스트 추천" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("오늘은 더 추천받을 수 없어요."));
    expect(screen.getByText("1/2 완료")).toBeInTheDocument();
  });

  it("shows no button without an AI key", async () => {
    server.use(http.get("/api/v1/operator/task-suggest", () => HttpResponse.json({ available: false })));
    await login({ userId: localUsers[0].userId });
    renderDetail();
    expect(await screen.findByRole("button", { name: "항목 추가" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "AI로 체크리스트 추천" })).not.toBeInTheDocument();
  });

  it("hides the button once the task is done", async () => {
    await login({ userId: localUsers[0].userId });
    renderDetail();
    await enableComplete();
    expect(await screen.findByRole("button", { name: "AI로 체크리스트 추천" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "할 일 완료" }));
    await screen.findByRole("button", { name: "다시 진행" });
    expect(screen.queryByRole("button", { name: "AI로 체크리스트 추천" })).not.toBeInTheDocument();
  });
});
