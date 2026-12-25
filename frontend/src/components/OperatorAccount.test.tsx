import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it } from "vitest";
import { server } from "../mocks/server";
import { createQueryClient } from "../api/queryClient";
import { queryKeys } from "../api/queryKeys";
import type { OperatorSession } from "../api/session";
import type { SpaceListItem } from "../api/spaces";
import { useCurrentSpace } from "../api/useCurrentSpace";
import { OperatorShell } from "./OperatorShell";

/** #606: the block under the menu names the organization and account, and opens the account menu. */
const owner = { userId: "00000000-0000-4000-8000-000000000001", displayName: "이서연", email: "seoyeon@example.org" };
const dream: SpaceListItem = { spaceId: "00000000-0000-4000-8000-0000000000a1", name: "드림공동체", role: "OWNER" };
const youth: SpaceListItem = { spaceId: "00000000-0000-4000-8000-0000000000a2", name: "청년부", role: "MEMBER" };

function Page() {
  const { space } = useCurrentSpace();
  const location = useLocation();
  return (
    <OperatorShell title="행사" spaceName={space?.name}>
      <p data-testid="path">{location.pathname}</p>
      <p data-testid="from">{(location.state as { from?: string } | null)?.from}</p>
    </OperatorShell>
  );
}

function renderShell(me: OperatorSession, spaces: SpaceListItem[] = [dream, youth], path = "/organization/members") {
  const client = createQueryClient();
  client.setQueryData(queryKeys.me, me);
  client.setQueryData(queryKeys.spaces, {
    items: spaces,
    page: { number: 0, size: 50, totalItems: spaces.length, totalPages: 1 },
  });
  client.setQueryData(queryKeys.spaceMembers(dream.spaceId), { items: [] });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="*" element={<Page />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return client;
}

/** The sidebar's block; jsdom also renders the closed drawer's copy only while it is open. */
function trigger() {
  return screen.getAllByRole("button", { name: /^계정과 조직/ })[0];
}

/** 설정 (#1461), opened from the sidebar's account menu. */
function openSettings() {
  fireEvent.click(trigger());
  fireEvent.click(screen.getByRole("menuitem", { name: "설정" }));
  return screen.getByRole("dialog", { name: "설정" });
}

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("operator account menu (#606)", () => {
  it("names the organization and the signed-in email under the menu", () => {
    renderShell(owner);
    const button = trigger();
    expect(within(button).getByText("드림공동체")).toBeInTheDocument();
    expect(within(button).getByText("seoyeon@example.org")).toBeInTheDocument();
    expect(button).toHaveAttribute("aria-haspopup", "menu");
    expect(button).toHaveAttribute("title", "드림공동체\n이서연\nseoyeon@example.org");
  });

  it("opens with the account, the organizations, 다른 계정으로 로그인 and 로그아웃", () => {
    renderShell(owner);
    fireEvent.click(trigger());
    const menu = screen.getByRole("menu", { name: "계정과 조직" });
    expect(within(menu).getByText("이서연")).toBeInTheDocument();
    expect(within(menu).getByText("seoyeon@example.org")).toBeInTheDocument();
    expect(within(menu).getByRole("menuitemradio", { name: "드림공동체" })).toHaveAttribute("aria-checked", "true");
    expect(within(menu).getByRole("menuitemradio", { name: "청년부" })).toHaveAttribute("aria-checked", "false");
    expect(within(menu).getByRole("menuitem", { name: "다른 계정으로 로그인" })).toBeInTheDocument();
    expect(within(menu).getByRole("menuitem", { name: "로그아웃" })).toBeInTheDocument();
    expect(within(menu).getByRole("menuitemradio", { name: "드림공동체" })).toHaveFocus();
  });

  it("signs every other browser out, keeps this one and says so in the row (DEC-161)", async () => {
    let body: unknown = null;
    server.use(
      http.post("/api/v1/operator/sessions/sign-out-others", async ({ request }) => {
        body = await request.json();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderShell(owner);
    const settings = openSettings();
    fireEvent.click(within(settings).getByRole("button", { name: "다른 기기 모두 로그아웃" }));
    expect(await within(settings).findByText("끝났어요")).toBeInTheDocument();
    expect(body).toEqual({ keepEndpoint: null });
    expect(screen.queryByText("/login")).not.toBeInTheDocument();
  });

  it("deletes the account after naming what goes with it, then leaves for sign-in (#1394)", async () => {
    let deleted = false;
    server.use(
      http.get("/api/v1/operator/me/deletion", () =>
        HttpResponse.json({ spaces: [{ spaceId: dream.spaceId, name: "드림공동체", role: "OWNER", deleted: true, events: 2 }], blocks: [] }),
      ),
      http.post("/api/v1/operator/me/delete", () => {
        deleted = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderShell(owner);
    fireEvent.click(within(openSettings()).getByRole("button", { name: "계정 삭제" }));
    const dialog = screen.getByRole("dialog");
    expect(await within(dialog).findByText("드림공동체도 같이 지워져요. 되돌릴 수 없어요.")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "삭제" })).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText("조직 이름을 적어 주세요"), { target: { value: "드림공동체" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "삭제" }));
    expect(await screen.findByText("/login")).toBeInTheDocument();
    expect(deleted).toBe(true);
  });

  it("keeps 삭제 off while the account still owns an organization others are in (#1394)", async () => {
    server.use(
      http.get("/api/v1/operator/me/deletion", () =>
        HttpResponse.json({ spaces: [], blocks: [{ kind: "SPACE_OWNER", spaceName: "드림공동체", eventName: null }] }),
      ),
    );
    renderShell(owner);
    fireEvent.click(within(openSettings()).getByRole("button", { name: "계정 삭제" }));
    expect(await screen.findByText("드림공동체 대표를 먼저 넘겨야 해요")).toBeInTheDocument();
    expect(within(screen.getByRole("dialog")).getByRole("button", { name: "삭제" })).toBeDisabled();
    // 취소 goes back to 설정.
    fireEvent.click(screen.getByRole("button", { name: "취소" }));
    expect(screen.getByRole("dialog", { name: "설정" })).toBeInTheDocument();
  });

  it("turns 다크 모드 on and off for this browser and keeps 설정 open (#1192, #1461)", () => {
    renderShell(owner);
    const settings = openSettings();
    const dark = within(settings).getByRole("switch", { name: "다크 모드" });
    expect(dark).toHaveAttribute("aria-checked", "false");

    fireEvent.click(dark);
    expect(dark).toHaveAttribute("aria-checked", "true");
    expect(localStorage.getItem("scene.operatorTheme")).toBe("dark");
    expect(settings).toBeInTheDocument();

    fireEvent.click(dark);
    expect(dark).toHaveAttribute("aria-checked", "false");
    expect(localStorage.getItem("scene.operatorTheme")).toBeNull();
  });

  it("keeps the personal settings in 설정 only, and Escape gives focus back to the block (#1461)", () => {
    renderShell(owner);
    fireEvent.click(trigger());
    const menu = screen.getByRole("menu", { name: "계정과 조직" });
    expect(within(menu).getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["설정", "다른 계정으로 로그인", "로그아웃"]);
    fireEvent.click(within(menu).getByRole("menuitem", { name: "설정" }));
    const settings = screen.getByRole("dialog", { name: "설정" });
    expect(within(settings).getByRole("button", { name: "이름: 이서연" })).toBeInTheDocument();
    expect(within(settings).getByText("seoyeon@example.org")).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger()).toHaveFocus();
  });

  it("goes to AI 사용 내역 and takes the way back along (#1461)", () => {
    renderShell(owner);
    fireEvent.click(within(openSettings()).getByRole("button", { name: "AI 사용 내역" }));
    expect(screen.getByTestId("path")).toHaveTextContent("/ai-usage");
    expect(screen.getByTestId("from")).toHaveTextContent("/organization/members");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("opens 설정 in place of the phone drawer, then gives focus back to 메뉴 열기 (#1461)", () => {
    renderShell(owner);
    const opener = screen.getByRole("button", { name: "메뉴 열기" });
    fireEvent.click(opener);
    const drawer = screen.getByRole("dialog", { name: "운영 메뉴" });
    fireEvent.click(within(drawer).getByRole("button", { name: /^계정과 조직/ }));
    fireEvent.click(within(drawer).getByRole("menuitem", { name: "설정" }));
    expect(screen.queryByRole("dialog", { name: "운영 메뉴" })).not.toBeInTheDocument();
    const settings = screen.getByRole("dialog", { name: "설정" });
    expect(settings).toHaveFocus();
    fireEvent.click(within(settings).getByRole("button", { name: "닫기" }));
    expect(opener).toHaveFocus();
  });

  it("switches the organization, keeps it after a reload, drops the old organization's data, and opens 행사", () => {
    const client = renderShell(owner);
    fireEvent.click(trigger());
    fireEvent.click(screen.getByRole("menuitemradio", { name: "청년부" }));
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(screen.getByTestId("path")).toHaveTextContent("/events");
    expect(within(trigger()).getByText("청년부")).toBeInTheDocument();
    expect(client.getQueryData(queryKeys.spaceMembers(dream.spaceId))).toBeUndefined();
    expect(client.getQueryData(queryKeys.me)).toEqual(owner);

    cleanup();
    renderShell(owner);
    expect(within(trigger()).getByText("청년부")).toBeInTheDocument();
  });

  it("falls back to the first organization when the remembered one is gone", () => {
    renderShell(owner);
    fireEvent.click(trigger());
    fireEvent.click(screen.getByRole("menuitemradio", { name: "청년부" }));
    cleanup();
    renderShell(owner, [dream]);
    expect(within(trigger()).getByText("드림공동체")).toBeInTheDocument();
  });

  it("shows the name when the session has no email, and leaves out the organization list without one", () => {
    renderShell({ ...owner, email: null }, []);
    expect(within(trigger()).getByText("이서연")).toBeInTheDocument();
    fireEvent.click(trigger());
    const menu = screen.getByRole("menu", { name: "계정과 조직" });
    expect(within(menu).queryByRole("menuitemradio")).toBeNull();
    expect(within(menu).queryByText(/@/)).toBeNull();
  });

  it("closes on Escape and gives focus back to the block", () => {
    renderShell(owner);
    fireEvent.click(trigger());
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(trigger()).toHaveFocus();
  });

  it("offers the same menu in the phone drawer, and a switch closes the drawer", () => {
    renderShell(owner);
    fireEvent.click(screen.getByRole("button", { name: "메뉴 열기" }));
    const dialog = screen.getByRole("dialog", { name: "운영 메뉴" });
    fireEvent.click(within(dialog).getByRole("button", { name: /^계정과 조직/ }));
    fireEvent.click(within(dialog).getByRole("menuitemradio", { name: "청년부" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByTestId("path")).toHaveTextContent("/events");
  });
});
