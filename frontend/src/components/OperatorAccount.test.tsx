import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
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

  it("turns 다크 모드 on and off for this browser and keeps the menu open (#1192)", () => {
    renderShell(owner);
    fireEvent.click(trigger());
    const menu = screen.getByRole("menu", { name: "계정과 조직" });
    const dark = within(menu).getByRole("menuitemcheckbox", { name: "다크 모드" });
    expect(dark).toHaveAttribute("aria-checked", "false");

    fireEvent.click(dark);
    expect(dark).toHaveAttribute("aria-checked", "true");
    expect(localStorage.getItem("scene.operatorTheme")).toBe("dark");
    expect(screen.getByRole("menu", { name: "계정과 조직" })).toBeInTheDocument();

    fireEvent.click(dark);
    expect(dark).toHaveAttribute("aria-checked", "false");
    expect(localStorage.getItem("scene.operatorTheme")).toBeNull();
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
