import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { createQueryClient } from "../api/queryClient";
import { login } from "../api/session";
import { localEvent, localUsers } from "../mocks/fixtures/seed";
import { http } from "msw";
import { problem } from "../mocks/problem";
import { operatorRequests } from "../mocks/operatorStore";
import { server } from "../mocks/server";
import { TaskCreateDrawer } from "./TaskCreateDrawer";

function renderDrawer() {
  const onClose = vi.fn();
  render(
    <QueryClientProvider client={createQueryClient()}>
      <TaskCreateDrawer eventId={localEvent.eventId} onClose={onClose} onCreated={() => undefined} />
    </QueryClientProvider>,
  );
  return { drawer: screen.getByRole("dialog", { name: "새 할 일 만들기" }), onClose };
}

function created() {
  return operatorRequests.filter((request) => request.method === "POST" && request.url.endsWith("/tasks")).at(-1);
}

describe("task create drawer checklist (#1000)", () => {
  it("sends the typed lines in order, trimmed, and drops empty and removed lines", async () => {
    await login({ userId: localUsers[0].userId });
    const { drawer, onClose } = renderDrawer();
    fireEvent.change(within(drawer).getByRole("textbox", { name: "할 일 제목" }), { target: { value: "명단 정리" } });
    const first = within(drawer).getByRole("textbox", { name: "체크리스트 항목 1" });
    fireEvent.change(first, { target: { value: "  명단 출력 " } });
    // Enter opens the next line instead of creating the task.
    fireEvent.keyDown(first, { key: "Enter" });
    const second = within(drawer).getByRole("textbox", { name: "체크리스트 항목 2" });
    expect(second).toHaveFocus();
    fireEvent.change(second, { target: { value: "지울 줄" } });
    fireEvent.click(within(drawer).getByRole("button", { name: "체크리스트 추가" }));
    fireEvent.change(within(drawer).getByRole("textbox", { name: "체크리스트 항목 3" }), { target: { value: "배포" } });
    fireEvent.click(within(drawer).getByRole("button", { name: "체크리스트 추가" }));
    expect(within(drawer).getByRole("textbox", { name: "체크리스트 항목 4" })).toHaveValue("");

    fireEvent.click(within(drawer).getByRole("button", { name: "체크리스트 항목 2 메뉴" }));
    fireEvent.click(within(drawer).getByRole("menuitem", { name: "삭제" }));
    expect(within(drawer).queryByDisplayValue("지울 줄")).not.toBeInTheDocument();

    fireEvent.click(within(drawer).getByRole("button", { name: "할 일 만들기" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(created()?.body).toEqual({ title: "명단 정리", checklist: ["명단 출력", "배포"] });
  });

  it("leaves checklist out when every line is empty", async () => {
    await login({ userId: localUsers[0].userId });
    const { drawer, onClose } = renderDrawer();
    fireEvent.change(within(drawer).getByRole("textbox", { name: "할 일 제목" }), { target: { value: "간식" } });
    fireEvent.change(within(drawer).getByRole("textbox", { name: "체크리스트 항목 1" }), { target: { value: "   " } });
    fireEvent.click(within(drawer).getByRole("button", { name: "할 일 만들기" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(created()?.body).toEqual({ title: "간식" });
  });

  it("stops offering new lines at 20", async () => {
    await login({ userId: localUsers[0].userId });
    const { drawer } = renderDrawer();
    for (let line = 1; line < 20; line++) fireEvent.click(within(drawer).getByRole("button", { name: "체크리스트 추가" }));
    expect(within(drawer).getByRole("textbox", { name: "체크리스트 항목 20" })).toBeInTheDocument();
    expect(within(drawer).queryByRole("button", { name: "체크리스트 추가" })).not.toBeInTheDocument();
    expect(screen.queryByText("체크리스트는 20개까지 넣을 수 있어요.")).not.toBeInTheDocument();
  });
});

describe("task create drawer AI checklist (#1459)", () => {
  const ask = "AI로 체크리스트 추천";
  const path = "/api/v1/operator/events/:eventId/tasks/checklist-suggest";

  it("fills the lines from what is typed and stores nothing until the task is made", async () => {
    await login({ userId: localUsers[0].userId });
    const { drawer, onClose } = renderDrawer();
    fireEvent.change(within(drawer).getByRole("textbox", { name: "할 일 제목" }), { target: { value: "현수막" } });
    fireEvent.change(within(drawer).getByRole("textbox", { name: "내용 (선택)" }), { target: { value: "2장" } });
    fireEvent.change(within(drawer).getByRole("textbox", { name: "체크리스트 항목 1" }), { target: { value: "업체 견적 받기" } });
    fireEvent.click(within(drawer).getByRole("button", { name: "체크리스트 추가" }));
    const before = operatorRequests.length;
    fireEvent.click(await within(drawer).findByRole("button", { name: ask }));
    expect(await within(drawer).findByDisplayValue("받은 물품 확인하기")).toBeInTheDocument();
    const sent = operatorRequests.slice(before).filter((request) => request.method === "POST");
    expect(sent.map((request) => request.body)).toEqual([
      { title: "현수막", description: "2장", checklist: ["업체 견적 받기"], teamId: null },
    ]);
    // Everything comes in checked; an unchecked line stays out of the task.
    const picks = within(within(drawer).getByRole("group", { name: "체크리스트 (선택)" })).getAllByRole("checkbox");
    expect(picks).toHaveLength(5);
    for (const pick of picks) expect(pick).toBeChecked();
    fireEvent.click(within(drawer).getByRole("checkbox", { name: "결제 방법 확인 넣기" }));
    fireEvent.click(within(drawer).getByRole("button", { name: "할 일 만들기" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect((created()?.body as { checklist: string[] }).checklist).toEqual([
      "업체 견적 받기",
      "필요한 수량 정하기",
      "담당자와 일정 확인",
      "받은 물품 확인하기",
    ]);
  });

  it("asks for the title first", async () => {
    await login({ userId: localUsers[0].userId });
    const { drawer } = renderDrawer();
    fireEvent.click(await within(drawer).findByRole("button", { name: ask }));
    expect(await within(drawer).findByRole("alert")).toHaveTextContent("할 일 제목을 입력해 주세요.");
    expect(within(drawer).getByRole("textbox", { name: "할 일 제목" })).toHaveFocus();
  });

  it("keeps the typed lines when the AI fails", async () => {
    server.use(http.post(path, () => problem(502, "AI_FAILED")));
    await login({ userId: localUsers[0].userId });
    const { drawer } = renderDrawer();
    fireEvent.change(within(drawer).getByRole("textbox", { name: "할 일 제목" }), { target: { value: "현수막" } });
    fireEvent.change(within(drawer).getByRole("textbox", { name: "체크리스트 항목 1" }), { target: { value: "시안 받기" } });
    fireEvent.click(await within(drawer).findByRole("button", { name: ask }));
    expect(await within(drawer).findByRole("alert")).toHaveTextContent("추천을 받지 못했어요. 직접 추가해 주세요.");
    expect(within(drawer).getByRole("textbox", { name: "체크리스트 항목 1" })).toHaveValue("시안 받기");
  });
});
