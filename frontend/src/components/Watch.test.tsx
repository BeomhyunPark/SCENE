import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { App } from "../App";
import type { WatchEvent, WatchSpace } from "../api/watch";
import { problem } from "../mocks/problem";
import { server } from "../mocks/server";

const PATH = "/api/v1/operator/watch";

function event(name: string, done: Partial<WatchEvent> = {}): WatchEvent {
  return {
    eventId: name,
    name,
    lifecycleStatus: "DRAFT",
    startDate: "2027-01-09",
    endDate: "2027-01-10",
    dates: null,
    formMade: false,
    formOpened: false,
    applied: false,
    applications: 0,
    schedulePublished: false,
    ...done,
  };
}

function space(name: string, events: WatchEvent[], more: Partial<WatchSpace> = {}): WatchSpace {
  return { spaceId: name, name, ownerNames: ["김대표"], memberCount: 1, lastActiveAt: null, aiCalls: 0, aiCostUsd: 0, events, ...more };
}

function open(spaces: WatchSpace[]) {
  server.use(http.get(PATH, ({ request }) => (request.headers.get("X-Watch-Key") === "secret" ? HttpResponse.json({ spaces }) : problem(404, "RESOURCE_NOT_FOUND"))));
  return openAt("/x/secret");
}

function openAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

const names = () => screen.queryAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);

describe("조직 현황 (#1390)", () => {
  it("shows where each organization stopped, and narrows to one stop", async () => {
    open([
      space("사랑교회", [event("겨울 행사", { formMade: true }), event("빈 행사")], { aiCalls: 12, aiCostUsd: 0.42 }),
      space("은혜교회", [], { aiCostUsd: 1 }),
      space("소망교회", [event("캠프", { formMade: true, formOpened: true, applied: true, applications: 7, schedulePublished: true })]),
    ]);

    expect(await screen.findByRole("heading", { name: "조직 현황" })).toBeInTheDocument();
    expect(screen.getByText("이번 달 AI 약 $1.42")).toBeInTheDocument();
    expect(screen.getByText("김대표 · 멤버 1명 · AI 12번 약 $0.42")).toBeInTheDocument();
    const stops = within(screen.getByRole("group", { name: "멈춘 곳" }));
    expect(stops.getAllByRole("button").map((chip) => chip.textContent)).toEqual(["전체 3", "행사 만들기 전 1", "신청 열기 전 1", "다 마침 1"]);
    expect(screen.getByText("신청 7명")).toBeInTheDocument();

    fireEvent.click(stops.getByRole("button", { name: "신청 열기 전 1" }));
    expect(names()).toEqual(["사랑교회"]);
  });

  it("finds an organization by its name, owner or event", async () => {
    open([space("사랑 교회", [event("여름 캠프")]), space("은혜교회", [], { ownerNames: ["Lee"] })]);
    const search = await screen.findByRole("searchbox");

    fireEvent.change(search, { target: { value: "사랑교회" } });
    expect(names()).toEqual(["사랑 교회"]);
    fireEvent.change(search, { target: { value: "lee" } });
    expect(names()).toEqual(["은혜교회"]);
    fireEvent.change(search, { target: { value: "캠프" } });
    expect(names()).toEqual(["사랑 교회"]);
    fireEvent.change(search, { target: { value: "없는 곳" } });
    expect(screen.getByRole("status")).toHaveTextContent("찾는 조직이 없어요.");
  });

  it.each([
    [401, "AUTHENTICATION_REQUIRED"],
    [404, "RESOURCE_NOT_FOUND"],
  ])("looks like an address that does not exist on %i", async (status, code) => {
    const missing = openAt("/no-such-page");
    const page = missing.container.innerHTML;
    missing.unmount();

    server.use(http.get(PATH, () => problem(status, code)));
    const hidden = openAt("/x/secret");
    await screen.findByText("페이지를 찾을 수 없어요.");
    expect(hidden.container.innerHTML).toBe(page);
  });
});
