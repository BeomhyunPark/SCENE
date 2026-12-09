import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { http } from "msw";
import { describe, expect, it } from "vitest";
import { App } from "../App";
import { login } from "../api/session";
import { localUsers } from "../mocks/fixtures/seed";
import { problem } from "../mocks/problem";
import { server } from "../mocks/server";

const [OWNER, ADMIN] = localUsers.map((user) => user.userId);

function openApp(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

describe("조직 › 플랜·결제 (#889)", () => {
  it("shows the owner the current plan, the plans by month or year, and says payment is not open", async () => {
    await login({ userId: OWNER });
    openApp("/organization/plan");

    const tabs = await screen.findByRole("navigation", { name: "조직" });
    expect(within(tabs).getByRole("link", { name: "플랜·결제" })).toBeInTheDocument();

    const current = await screen.findByRole("region", { name: "현재 플랜" });
    expect(within(current).getByText("무료")).toBeInTheDocument();
    // Limits are off, so the count stands alone.
    expect(within(current).getByText(/^\d+개$/)).toBeInTheDocument();

    const cards = within(screen.getByRole("region", { name: "플랜 비교" })).getByRole("list", { name: "플랜" });
    const items = within(cards).getAllByRole("listitem");
    expect(items.map((item) => item.querySelector(".space-plan__price")?.textContent)).toEqual([
      "₩0",
      "₩19,000/월",
      "₩49,000/월",
    ]);
    expect(within(items[0]).getByText("지금 플랜")).toBeInTheDocument();
    expect(within(items[0]).getByRole("button", { name: "지금 쓰는 플랜" })).toBeDisabled();
    expect(within(items[2]).getByText("진행 중인 행사 제한 없음")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "연 결제 · 17% 할인" }));
    expect(items[1].querySelector(".space-plan__price")?.textContent).toBe("₩190,000/년");

    fireEvent.click(within(items[1]).getByRole("button", { name: "스탠다드로 바꾸기" }));
    expect(screen.getByRole("status")).toHaveTextContent("결제는 준비 중이에요.");

    expect(screen.getByText("등록된 결제 수단이 없어요.")).toBeInTheDocument();
    expect(screen.getByText("아직 청구 내역이 없어요.")).toBeInTheDocument();
  });

  it("does not show the tab to an admin", async () => {
    await login({ userId: ADMIN });
    openApp("/organization/members");

    const tabs = await screen.findByRole("navigation", { name: "조직" });
    expect(within(tabs).getByRole("link", { name: "멤버" })).toBeInTheDocument();
    expect(within(tabs).queryByRole("link", { name: "플랜·결제" })).not.toBeInTheDocument();
  });

  it("opens the plan from the limit notice when creating an event is refused", async () => {
    server.use(
      http.post("/api/v1/operator/spaces/:spaceId/events", () =>
        problem(409, "PLAN_LIMIT_REACHED", { plan: "FREE", limit: 1 }),
      ),
    );
    await login({ userId: OWNER });
    openApp("/events/new");

    fireEvent.change(await screen.findByLabelText(/행사명/), { target: { value: "겨울 수련회" } });
    fireEvent.click(screen.getByRole("button", { name: "행사 만들기" }));

    const dialog = await screen.findByRole("dialog", { name: "지금 플랜은 진행 중인 행사 1개까지예요" });
    fireEvent.click(within(dialog).getByRole("button", { name: "플랜 보기" }));

    expect(await screen.findByRole("region", { name: "현재 플랜" })).toBeInTheDocument();
  });

  it("tells an admin that the owner changes the plan", async () => {
    server.use(
      http.post("/api/v1/operator/spaces/:spaceId/events", () =>
        problem(409, "PLAN_LIMIT_REACHED", { plan: "FREE", limit: 1 }),
      ),
    );
    await login({ userId: ADMIN });
    openApp("/events/new");

    fireEvent.change(await screen.findByLabelText(/행사명/), { target: { value: "겨울 수련회" } });
    fireEvent.click(screen.getByRole("button", { name: "행사 만들기" }));

    const dialog = await screen.findByRole("dialog", { name: "지금 플랜은 진행 중인 행사 1개까지예요" });
    expect(within(dialog).getByText("플랜은 조직 대표 관리자가 바꿀 수 있어요.")).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: "플랜 보기" })).not.toBeInTheDocument();
  });
});
