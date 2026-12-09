import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { App } from "../App";
import { login } from "../api/session";
import { localEvent, localSpace, localUsers } from "../mocks/fixtures/seed";
import { addMembership } from "../mocks/operatorStore";
import { notifyOwners } from "../mocks/spaceNotificationStore";

const OWNER = localUsers[0].userId;
const WAIT = { timeout: 3000 };

function openApp(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

function made(title: string, kind: string, target: { type: string; id: string | null }, body: string | null = null) {
  notifyOwners(localSpace.spaceId, "someone-else", { kind, target, title, body });
}

describe("조직 알림 (#604)", () => {
  it("lists what happened in the organization, opens it, marks it read and clears the badge", async () => {
    made("새 행사가 만들어졌어요", "SPACE_EVENT_CREATED", { type: "EVENT", id: localEvent.eventId }, "겨울 수련회 · 김하나 님");
    made("새 멤버가 들어왔어요", "SPACE_MEMBER_JOINED", { type: "MEMBER", id: "m1" }, "이두리 님이 초대를 수락했어요");
    await login({ userId: OWNER });
    openApp("/notifications");

    const list = await screen.findByRole("list", { name: "알림 목록" }, WAIT);
    const rows = within(list).getAllByRole("link");
    // Newest first.
    expect(rows[0]).toHaveTextContent("새 멤버가 들어왔어요");
    expect(rows[0]).toHaveAttribute("href", "/members");
    expect(rows[1]).toHaveTextContent("겨울 수련회 · 김하나 님");
    expect(rows[1]).toHaveAttribute("href", `/events/${localEvent.eventId}`);
    expect(screen.getByText("읽지 않은 알림 2개")).toBeInTheDocument();
    // The menu shows the same count.
    await waitFor(() => expect(screen.getAllByLabelText("읽지 않은 알림 2개").length).toBeGreaterThan(0), WAIT);

    fireEvent.click(screen.getByRole("button", { name: "모두 읽음" }));
    await waitFor(() => expect(screen.queryByText(/^읽지 않은 알림 \d+개$/)).not.toBeInTheDocument(), WAIT);
    await waitFor(() => expect(screen.queryAllByLabelText(/읽지 않은 알림/)).toHaveLength(0), WAIT);
  });

  it("says so, in one line, when nothing has happened yet", async () => {
    await login({ userId: OWNER });
    openApp("/notifications");
    expect(await screen.findByText(/아직 알림이 없어요/, undefined, WAIT)).toBeInTheDocument();
    // 읽을 알림이 없으면 회색 비활성 버튼을 남기지 않는다 (#871).
    expect(screen.queryByRole("button", { name: "모두 읽음" })).not.toBeInTheDocument();
  });

  it("is for the OWNER only: an ADMIN has no 알림 menu and the address says why", async () => {
    const admin = localUsers[1].userId;
    addMembership(localSpace.spaceId, admin, "ADMIN");
    await login({ userId: admin });
    openApp("/notifications");
    expect(await screen.findByRole("heading", { name: "조직 대표 관리자만 볼 수 있어요" }, WAIT)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^알림/ })).not.toBeInTheDocument();
  });
});
