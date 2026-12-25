import type { ReactNode } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { chooseSpace } from "../api/currentSpace";
import { createQueryClient } from "../api/queryClient";
import { queryKeys } from "../api/queryKeys";
import type { SpaceRole } from "../api/spaces";
import { OperatorShell } from "./OperatorShell";

const SPACE = "11111111-1111-4111-8111-111111111111";

/**
 * The signed-in person's role in the organization is what decides 알림 in the organization menu
 * (#604): an OWNER sees it with the unread count, anyone else does not. `unread` is that count.
 */
function renderRoutes(path: string, routes: ReactNode, role: SpaceRole = "OWNER", unread = 0) {
  const client = createQueryClient();
  client.setQueryData(queryKeys.spaces, {
    items: [{ spaceId: SPACE, name: "Local space", role }],
    page: { number: 0, size: 20, totalItems: 1, totalPages: 1 },
  });
  client.setQueryData(queryKeys.spaceNotificationsBadge(SPACE), { items: [], unreadCount: unread, nextBefore: null });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>{routes}</MemoryRouter>
    </QueryClientProvider>,
  );
}

function renderOrgAt(path: string, role: SpaceRole = "OWNER", unread = 0) {
  return renderRoutes(
    path,
    <Routes>
      <Route
        path="*"
        element={
          <OperatorShell title="조직" spaceName="Local space">
            <p>본문</p>
          </OperatorShell>
        }
      />
    </Routes>,
    role,
    unread,
  );
}

const orgMenus = [
  ["행사", "/events"],
  ["알림", "/notifications"],
  ["조직", "/organization"],
] as const;

/** Menus that would only open "준비 중": hidden until their screens exist; their addresses stay (#495). */
const pendingOrgMenus = [
  ["기록", "/history"],
  ["안내", "/guides"],
  ["일정", "/schedule"],
  ["연동", "/integrations"],
] as const;

/** Event operation menus live only inside an event (#376). */
const eventOnlyMenus = ["행사 운영", "할 일", "현장 운영", "참가 현황", "운영 멤버", "조 편성"] as const;

/** The sidebar menu; the phone bottom bar repeats a few links, and jsdom shows both. */
function sidebar() {
  return within(screen.getByRole("navigation", { name: "운영 메뉴" }));
}

function renderAt(path: string) {
  return renderRoutes(
    path,
    <Routes>
      <Route
        path="/events/:eventId/*"
        element={
          <OperatorShell
            title="Local event"
            spaceName="Local space"
            eventName="Local event"
            eventHref="/events/e1"
          >
            <p>본문</p>
          </OperatorShell>
        }
      />
    </Routes>,
  );
}

describe("operator shell", () => {
  it("highlights the participants item on the participants page", () => {
    renderAt("/events/e1/participants");
    expect(sidebar().getByRole("link", { name: "참가 현황" })).toHaveAttribute("aria-current", "page");
    expect(sidebar().getByRole("link", { name: "Local event 홈" })).not.toHaveAttribute("aria-current");
  });

  it("keeps the participants item current on the setup page", () => {
    renderAt("/events/e1/participants/setup");
    expect(sidebar().getByRole("link", { name: "참가 현황" })).toHaveAttribute("aria-current", "page");
  });

  it("highlights the event on its home and tasks on the task list", () => {
    renderAt("/events/e1");
    expect(sidebar().getByRole("link", { name: "Local event 홈" })).toHaveAttribute("aria-current", "page");
    cleanup();
    renderAt("/events/e1/tasks/task-1");
    expect(sidebar().getByRole("link", { name: "할 일" })).toHaveAttribute("aria-current", "page");
  });

  it("links every organization menu to its own address", () => {
    renderOrgAt("/events");
    for (const [label, href] of orgMenus) {
      expect(sidebar().getByRole("link", { name: label })).toHaveAttribute("href", href);
    }
    expect(sidebar().getAllByRole("link")).toHaveLength(orgMenus.length);
  });

  it("shows 알림 only to an organization OWNER, with the unread count (#604)", () => {
    renderOrgAt("/events", "OWNER", 3);
    expect(sidebar().getByRole("link", { name: /^알림/ })).toHaveAttribute("href", "/notifications");
    expect(sidebar().getByLabelText("읽지 않은 알림 3개")).toBeInTheDocument();
    cleanup();
    for (const role of ["ADMIN", "MEMBER"] as const) {
      renderOrgAt("/events", role, 3);
      expect(sidebar().queryByRole("link", { name: /알림/ })).not.toBeInTheDocument();
      expect(sidebar().getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(["/events", "/organization"]);
      cleanup();
    }
  });

  it("follows the organization picked in the account menu, not the first one (#666)", () => {
    const OTHER = "22222222-2222-4222-8222-222222222222";
    function renderTwo(firstRole: SpaceRole, secondRole: SpaceRole) {
      const client = createQueryClient();
      client.setQueryData(queryKeys.spaces, {
        items: [
          { spaceId: SPACE, name: "가 조직", role: firstRole },
          { spaceId: OTHER, name: "나 조직", role: secondRole },
        ],
        page: { number: 0, size: 20, totalItems: 2, totalPages: 1 },
      });
      client.setQueryData(queryKeys.spaceNotificationsBadge(SPACE), { items: [], unreadCount: 2, nextBefore: null });
      client.setQueryData(queryKeys.spaceNotificationsBadge(OTHER), { items: [], unreadCount: 1, nextBefore: null });
      return render(
        <QueryClientProvider client={client}>
          <MemoryRouter initialEntries={["/events"]}>
            <OperatorShell title="조직" spaceName="나 조직">
              <p>본문</p>
            </OperatorShell>
          </MemoryRouter>
        </QueryClientProvider>,
      );
    }
    chooseSpace(OTHER);
    // OWNER of the first, MEMBER of the picked second: no 알림.
    renderTwo("OWNER", "MEMBER");
    expect(sidebar().queryByRole("link", { name: /알림/ })).not.toBeInTheDocument();
    cleanup();
    // MEMBER of the first, OWNER of the picked second: 알림 with the second's unread count.
    renderTwo("MEMBER", "OWNER");
    expect(sidebar().getByRole("link", { name: /^알림/ })).toHaveAttribute("href", "/notifications");
    expect(sidebar().getByLabelText("읽지 않은 알림 1개")).toBeInTheDocument();
  });

  it("hides the not-ready organization menus, and marks none current at their addresses (#495)", () => {
    for (const [label, href] of pendingOrgMenus) {
      renderOrgAt(href);
      expect(sidebar().queryByRole("link", { name: label })).not.toBeInTheDocument();
      expect(sidebar().getAllByRole("link").filter((link) => link.getAttribute("aria-current") === "page")).toHaveLength(0);
      cleanup();
    }
  });

  it("shows no event operation menu outside an event (#376)", () => {
    renderOrgAt("/organization");
    for (const label of eventOnlyMenus) {
      expect(sidebar().queryByText(label)).not.toBeInTheDocument();
    }
  });

  it("marks only the menu for the current address", () => {
    for (const [label, href] of orgMenus) {
      renderOrgAt(href);
      const current = sidebar()
        .getAllByRole("link")
        .filter((link) => link.getAttribute("aria-current") === "page")
        .map((link) => link.textContent);
      expect(current).toEqual([label]);
      cleanup();
    }
  });

  it("links the event sidebar's 행사 설정 and 기능 더하기 to this event (#1006)", () => {
    renderAt("/events/e1");
    expect(sidebar().getByRole("link", { name: "기능 추가" })).toHaveAttribute("href", "/events/e1/features");
    expect(sidebar().getByRole("link", { name: "행사 설정" })).toHaveAttribute("href", "/events/e1/settings");
    cleanup();
    renderAt("/events/e1/settings");
    expect(sidebar().getByRole("link", { name: "행사 설정" })).toHaveAttribute("aria-current", "page");
    expect(sidebar().getByRole("link", { name: "Local event 홈" })).not.toHaveAttribute("aria-current");
    cleanup();
    renderAt("/events/e1/features");
    expect(sidebar().getByRole("link", { name: "기능 추가" })).toHaveAttribute("aria-current", "page");
  });

  it("offers 로그아웃 from the account menu in the organization and event sidebars (#606)", () => {
    renderOrgAt("/events");
    fireEvent.click(screen.getAllByRole("button", { name: /^계정과 조직/ })[0]);
    expect(screen.getByRole("menuitem", { name: "로그아웃" })).toBeInTheDocument();
    cleanup();
    renderAt("/events/e1");
    fireEvent.click(screen.getAllByRole("button", { name: /^계정과 조직/ })[0]);
    expect(screen.getByRole("menuitem", { name: "로그아웃" })).toBeInTheDocument();
  });

  it("shows 현장 운영 in the event sidebar", () => {
    renderAt("/events/e1/field");
    expect(sidebar().getByRole("link", { name: "현장 운영" })).toHaveAttribute("href", "/events/e1/field");
    expect(sidebar().getByRole("link", { name: "현장 운영" })).toHaveAttribute("aria-current", "page");
  });
});

describe("sidebar collapse", () => {
  afterEach(() => localStorage.clear());

  it("collapses to icons, keeps menu names, and remembers the choice", () => {
    renderOrgAt("/events");
    const toggle = screen.getByRole("button", { name: "사이드바 접기" });
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(toggle);
    expect(screen.getByRole("button", { name: "사이드바 펼치기" })).toHaveAttribute("aria-expanded", "false");
    expect(document.querySelector(".operator-shell")).toHaveClass("operator-shell--collapsed");
    expect(sidebar().getByRole("link", { name: "조직" })).toHaveAttribute("title", "조직");
    cleanup();

    renderOrgAt("/events");
    expect(screen.getByRole("button", { name: "사이드바 펼치기" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "사이드바 펼치기" }));
    expect(screen.getByRole("button", { name: "사이드바 접기" })).toBeInTheDocument();
    expect(localStorage.getItem("scene.operatorSidebar.collapsed")).toBeNull();
  });

  it("starts expanded when storage cannot be read", () => {
    const original = Storage.prototype.getItem;
    Storage.prototype.getItem = () => {
      throw new Error("blocked");
    };
    try {
      renderOrgAt("/events");
      expect(screen.getByRole("button", { name: "사이드바 접기" })).toBeInTheDocument();
    } finally {
      Storage.prototype.getItem = original;
    }
  });
});

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}

function renderDrawerAt(path: string, event = false) {
  return renderRoutes(
    path,
    <Routes>
      <Route
        path="*"
        element={
          event ? (
            <OperatorShell
              title="Local event"
              spaceName="Local space"
              eventName="Local event"
              eventHref="/events/e1"
            >
              <Where />
            </OperatorShell>
          ) : (
            <OperatorShell title="조직" spaceName="Local space">
              <Where />
            </OperatorShell>
          )
        }
      />
    </Routes>,
  );
}

function openDrawer() {
  fireEvent.click(screen.getByRole("button", { name: "메뉴 열기" }));
  return screen.getByRole("dialog", { name: "운영 메뉴" });
}

describe("phone menu drawer (#368)", () => {
  afterEach(() => localStorage.clear());

  it("opens from the header button with the sidebar's organization menus and current page", () => {
    renderDrawerAt("/events");
    const button = screen.getByRole("button", { name: "메뉴 열기" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button).toHaveAttribute("aria-haspopup", "dialog");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    const dialog = openDrawer();
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(button.getAttribute("aria-controls")).toBe(dialog.id);
    expect(dialog).toHaveAttribute("aria-modal", "true");
    for (const [label, href] of orgMenus) {
      expect(within(dialog).getByRole("link", { name: label })).toHaveAttribute("href", href);
    }
    for (const label of eventOnlyMenus) {
      expect(within(dialog).queryByText(label)).not.toBeInTheDocument();
    }
    expect(within(dialog).getByRole("link", { name: "행사" })).toHaveAttribute("aria-current", "page");
    expect(within(dialog).getByRole("button", { name: /^계정과 조직/ })).toBeInTheDocument();
    expect(within(dialog).getByText("Local space")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "메뉴 닫기" })).toHaveFocus();
    expect(document.body.style.overflow).toBe("hidden");
  });

  it("navigates on a menu tap, closes, and gives focus back to the menu button", () => {
    renderDrawerAt("/events");
    fireEvent.click(within(openDrawer()).getByRole("link", { name: "조직" }));
    expect(screen.getByTestId("where")).toHaveTextContent("/organization");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "메뉴 열기" })).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("button", { name: "메뉴 열기" })).toHaveFocus();
    expect(document.body.style.overflow).toBe("");
  });

  it("closes on Esc, the backdrop, and the close button", () => {
    renderDrawerAt("/events");
    const button = screen.getByRole("button", { name: "메뉴 열기" });

    openDrawer();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(button).toHaveFocus();

    openDrawer();
    fireEvent.click(document.querySelector(".operator-drawer__backdrop")!);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    fireEvent.click(within(openDrawer()).getByRole("button", { name: "메뉴 닫기" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(button).toHaveFocus();
    expect(screen.getByTestId("where")).toHaveTextContent("/events");
  });

  it("keeps Tab inside the drawer and makes the page behind inert", () => {
    renderDrawerAt("/events");
    const dialog = openDrawer();
    expect(document.querySelector(".operator-shell__main")).toHaveAttribute("inert");
    expect(document.querySelector(".operator-shell__sidebar")).toHaveAttribute("inert");
    const logo = within(dialog).getByRole("link", { name: "SCENE 홈" });
    const accountButton = within(dialog).getByRole("button", { name: /^계정과 조직/ });
    accountButton.focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(logo).toHaveFocus();
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(accountButton).toHaveFocus();
  });

  it("shows the event menus inside an event and opens 운영 멤버", () => {
    renderDrawerAt("/events/e1", true);
    const dialog = openDrawer();
    expect(within(dialog).getByRole("link", { name: "Local event 홈" })).toHaveAttribute("aria-current", "page");
    for (const label of ["할 일", "참가 현황", "현장 운영", "조 편성", "운영 멤버", "행사 설정"]) {
      expect(within(dialog).getByRole("link", { name: label })).toBeInTheDocument();
    }
    expect(within(dialog).queryByRole("link", { name: "다른 기능 시작" })).not.toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("link", { name: "운영 멤버" }));
    expect(screen.getByTestId("where")).toHaveTextContent("/events/e1/operators");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    const again = openDrawer();
    expect(within(again).getByRole("link", { name: "운영 멤버" })).toHaveAttribute("aria-current", "page");
    expect(within(again).getByRole("link", { name: "Local event 홈" })).not.toHaveAttribute("aria-current");
  });

  it("renders the drawer outside the collapsible sidebar, so collapse never applies to it", () => {
    localStorage.setItem("scene.operatorSidebar.collapsed", "1");
    renderDrawerAt("/events");
    const dialog = openDrawer();
    expect(dialog.closest(".operator-shell__sidebar")).toBeNull();
    expect(within(dialog).getByRole("link", { name: "조직" })).toBeVisible();
  });
});

describe("phone bottom bar (#368)", () => {
  const bar = () => within(screen.getByRole("navigation", { name: "주요 메뉴" }));
  const barLinks = () => bar().getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")]);

  it("offers only 행사·알림·조직 and 전체 메뉴 outside an event (#376)", () => {
    renderDrawerAt("/events");
    expect(barLinks()).toEqual([
      ["행사", "/events"],
      ["알림", "/notifications"],
      ["조직", "/organization"],
    ]);
    expect(bar().getByRole("link", { name: "행사" })).toHaveAttribute("aria-current", "page");
    expect(bar().getByRole("button", { name: "전체 메뉴" })).toHaveAttribute("aria-expanded", "false");
    cleanup();
    renderDrawerAt("/integrations");
    expect(bar().queryAllByRole("link").filter((link) => link.hasAttribute("aria-current"))).toEqual([]);
  });

  it("offers 홈·현장 운영·참가 현황·알림 inside an event and marks the current one", () => {
    renderDrawerAt("/events/e1/field", true);
    expect(barLinks()).toEqual([
      ["홈", "/events/e1"],
      ["현장 운영", "/events/e1/field"],
      ["참가 현황", "/events/e1/participants"],
      ["알림", "/events/e1/notifications"],
    ]);
    expect(bar().getByRole("link", { name: "현장 운영" })).toHaveAttribute("aria-current", "page");
    expect(bar().getByRole("link", { name: "홈" })).not.toHaveAttribute("aria-current");
  });

  it("leaves 조 편성 to 전체 메뉴 and offers 참가 현황 on every event screen (#517)", () => {
    renderRoutes(
      "/events/e1/groups",
      <Routes>
        <Route
          path="*"
          element={
            <OperatorShell title="조 편성" spaceName="Local space" eventName="Local event" eventHref="/events/e1">
              <p>본문</p>
            </OperatorShell>
          }
        />
      </Routes>,
    );
    expect(barLinks()).toEqual([
      ["홈", "/events/e1"],
      ["현장 운영", "/events/e1/field"],
      ["참가 현황", "/events/e1/participants"],
      ["알림", "/events/e1/notifications"],
    ]);
    expect(bar().queryAllByRole("link").filter((link) => link.hasAttribute("aria-current"))).toEqual([]);
  });

  it("marks 알림 on the notifications page and 조직 on both organization tabs (#625)", () => {
    renderDrawerAt("/notifications");
    expect(bar().getByRole("link", { name: "알림" })).toHaveAttribute("aria-current", "page");
    cleanup();
    renderDrawerAt("/organization/members");
    expect(bar().getByRole("link", { name: "조직" })).toHaveAttribute("aria-current", "page");
  });

  it("opens the same drawer from 전체 메뉴 and gives focus back to it", () => {
    renderDrawerAt("/events");
    const all = bar().getByRole("button", { name: "전체 메뉴" });
    fireEvent.click(all);
    const dialog = screen.getByRole("dialog", { name: "운영 메뉴" });
    expect(all).toHaveAttribute("aria-expanded", "true");
    expect(all.getAttribute("aria-controls")).toBe(dialog.id);
    expect(screen.getByRole("button", { name: "메뉴 열기", hidden: true }).getAttribute("aria-controls")).toBe(dialog.id);
    expect(document.querySelector(".operator-bottom-nav")).toHaveAttribute("inert");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(all).toHaveFocus();
  });
});

describe("logo goes home", () => {
  afterEach(() => localStorage.clear());

  it("inside an event the organization's name takes SCENE's place and goes to the event list", () => {
    renderDrawerAt("/events/e1/settings", true);
    expect(screen.queryByRole("link", { name: "SCENE 홈" })).toBeNull();
    const sidebar = within(document.querySelector<HTMLElement>(".operator-shell__sidebar")!);
    fireEvent.click(sidebar.getByRole("link", { name: "Local space" }));
    expect(screen.getByTestId("where")).toHaveTextContent(/^\/events$/);
  });

  it("drawer logo closes the drawer and goes to the event list", () => {
    renderDrawerAt("/organization");
    const dialog = openDrawer();
    fireEvent.click(within(dialog).getByRole("link", { name: "SCENE 홈" }));
    expect(screen.getByTestId("where")).toHaveTextContent(/^\/events$/);
    expect(screen.queryByRole("dialog", { name: "운영 메뉴" })).toBeNull();
  });

  it("puts the event name after the screen name on one line (2026-12-08 phone feedback)", () => {
    renderRoutes(
      "/events/e1/groups",
      <Routes>
        <Route
          path="*"
          element={
            <OperatorShell title="조 편성" spaceName="Local space" eventName="Local event" eventHref="/events/e1">
              <p>본문</p>
            </OperatorShell>
          }
        />
      </Routes>,
    );
    const heading = screen.getByRole("heading", { level: 1, name: "조 편성" });
    const event = heading.nextElementSibling;
    expect(event).toHaveClass("operator-shell__event");
    expect(event).toHaveTextContent("Local event");
  });
});

describe("event features (#1005)", () => {
  const ALL = ["groups", "rooms", "meals", "rides", "checkin", "tasks", "wrapup"];

  /** An event shell whose event answer is already cached with these features on. */
  function renderEventWith(path: string, features: string[], title = "Local event") {
    const client = createQueryClient();
    client.setQueryData(queryKeys.spaces, {
      items: [{ spaceId: SPACE, name: "Local space", role: "OWNER" }],
      page: { number: 0, size: 20, totalItems: 1, totalPages: 1 },
    });
    client.setQueryData(queryKeys.event("e1"), {
      eventId: "e1",
      name: "Local event",
      lifecycleStatus: "DRAFT",
      startDate: null,
      endDate: null,
      place: null,
      eventType: null,
      lifecycleVersion: 0,
      spaceId: SPACE,
      spaceName: "Local space",
      features,
    });
    return render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route
              path="*"
              element={
                <OperatorShell title={title} spaceName="Local space" eventName="Local event" eventHref="/events/e1">
                  <p>본문</p>
                </OperatorShell>
              }
            />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
  }

  function menuLabels() {
    return sidebar()
      .getAllByRole("link")
      .map((link) => link.textContent?.trim())
      .filter((label) => label && label !== "SCENE");
  }

  it("shows only the skeleton menus when no feature is on", () => {
    renderEventWith("/events/e1", []);
    for (const label of ["Local event 홈", "알림", "참가 현황", "일정표", "공지", "운영 멤버", "기록", "행사 설정"]) {
      expect(sidebar().getByRole("link", { name: label })).toBeInTheDocument();
    }
    for (const label of ["할 일", "현장 운영", "식수 현황", "조 편성", "숙소", "차량"]) {
      expect(sidebar().queryByRole("link", { name: label })).not.toBeInTheDocument();
    }
  });

  it("keeps every menu, in the same order, when every feature is on (1월 수련회)", () => {
    renderEventWith("/events/e1", ALL);
    const all = menuLabels();
    cleanup();
    renderAt("/events/e1");
    expect(menuLabels()).toEqual(all);
    expect(all).toEqual(expect.arrayContaining(["할 일", "현장 운영", "식수 현황", "조 편성", "숙소", "차량"]));
  });

  it("shows a menu once its feature is on", () => {
    renderEventWith("/events/e1", ["rooms"]);
    expect(sidebar().getByRole("link", { name: "숙소" })).toHaveAttribute("href", "/events/e1/rooms");
    expect(sidebar().queryByRole("link", { name: "조 편성" })).not.toBeInTheDocument();
  });

  it("puts 일정표 in the phone bar when 현장 운영 is off", () => {
    renderEventWith("/events/e1", []);
    const bar = within(screen.getByRole("navigation", { name: "주요 메뉴" }));
    expect(bar.getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["홈", "/events/e1"],
      ["일정표", "/events/e1/schedule"],
      ["참가 현황", "/events/e1/participants"],
      ["알림", "/events/e1/notifications"],
    ]);
  });

  it("tells a typed address of a feature that is off, instead of its page", () => {
    renderEventWith("/events/e1/groups", ["rooms"], "조 편성");
    expect(screen.getByRole("heading", { name: "조 편성 기능은 꺼져 있어요" })).toBeInTheDocument();
    expect(screen.queryByText("본문")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "행사로 돌아가기" })).toHaveAttribute("href", "/events/e1");
  });

  it("opens the page as before when its feature is on", () => {
    renderEventWith("/events/e1/groups", ["groups"], "조 편성");
    expect(screen.getByText("본문")).toBeInTheDocument();
  });
});
