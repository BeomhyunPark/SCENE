import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { createQueryClient } from "../api/queryClient";
import { login } from "../api/session";
import { localEvent, localUsers } from "../mocks/fixtures/seed";
import { operatorRequests } from "../mocks/operatorStore";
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
