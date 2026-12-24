import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { App } from "../App";
import type { WatchEvent, WatchSpace, WatchStep, WatchView } from "../api/watch";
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
  return { spaceId: name, name, ownerNames: ["김*표"], memberCount: 1, lastActiveAt: null, aiCalls: 0, aiCostUsd: 0, events, ...more };
}

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

function open(spaces: WatchSpace[], more: Partial<WatchView> = {}) {
  const view: WatchView = { spaces, newcomers: [], ai: [], features: [], errors: [], ...more };
  server.use(http.get(PATH, ({ request }) => (request.headers.get("X-Watch-Key") === "secret" ? HttpResponse.json(view) : problem(404, "RESOURCE_NOT_FOUND"))));
  return openAt("/x/secret");
}

function openAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

const names = () => screen.queryAllByRole("heading", { level: 3 }).map((heading) => heading.textContent);

describe("조직 현황 (#1390)", () => {
  it("shows where each organization stopped, and narrows to one stop", async () => {
    open([
      space("사랑교회", [event("겨울 행사", { formMade: true }), event("빈 행사")], { aiCalls: 12, aiCostUsd: 0.42 }),
      space("은혜교회", [], { aiCostUsd: 1 }),
      space("소망교회", [event("캠프", { formMade: true, formOpened: true, applied: true, applications: 7, schedulePublished: true })]),
    ]);

    expect(await screen.findByRole("heading", { name: "조직 현황" })).toBeInTheDocument();
    expect(screen.getByText("김*표 · 멤버 1명 · AI 12번 약 $0.42")).toBeInTheDocument();
    const stops = within(screen.getByRole("group", { name: "멈춘 곳" }));
    expect(stops.getAllByRole("button").map((chip) => chip.textContent)).toEqual(["전체 3", "행사 만들기 전 1", "신청 열기 전 1", "다 마침 1"]);
    expect(screen.getByText("신청 7명")).toBeInTheDocument();

    fireEvent.click(stops.getByRole("button", { name: "신청 열기 전 1" }));
    expect(names()).toEqual(["사랑교회"]);
  });

  it("finds an organization by its name or event, never by a person", async () => {
    open([space("사랑 교회", [event("여름 캠프")]), space("은혜교회", [])]);
    const search = await screen.findByRole("searchbox");

    fireEvent.change(search, { target: { value: "사랑교회" } });
    expect(names()).toEqual(["사랑 교회"]);
    fireEvent.change(search, { target: { value: "김" } });
    expect(names()).toEqual([]);
    fireEvent.change(search, { target: { value: "캠프" } });
    expect(names()).toEqual(["사랑 교회"]);
    fireEvent.change(search, { target: { value: "없는 곳" } });
    expect(screen.getByRole("status")).toHaveTextContent("찾는 조직이 없어요.");
  });

  it("puts what broke and who stopped early first", async () => {
    open(
      [
        space("방금 쓰는 교회", [], { lastActiveAt: ago(1) }),
        space("멈춘 교회", [event("빈 행사")], { lastActiveAt: ago(30) }),
        space("오류 난 교회", [event("빈 행사")], { lastActiveAt: ago(30) }),
        space("신청 기다리는 교회", [event("캠프", { formMade: true })], { lastActiveAt: ago(30) }),
        space("오래된 교회", [], { lastActiveAt: ago(60 * 24 * 8) }),
      ],
      {
        newcomers: [
          { name: "박*은", signedUpAt: ago(20), lastActiveAt: ago(10) },
          { name: "이*래", signedUpAt: ago(60 * 24 * 30), lastActiveAt: null },
        ],
        errors: [
          {
            errorId: "e1",
            spaceId: "오류 난 교회",
            spaceName: "오류 난 교회",
            eventName: "빈 행사",
            method: "POST",
            route: "/api/v1/operator/events/{eventId}/groups/auto",
            error: "AI_FAILED",
            place: "GroupAutoAssign.ask:210",
            times: 3,
            lastAt: ago(50),
          },
        ],
      },
    );
    const now = within(await screen.findByRole("region", { name: "챙길 곳 3" }));
    expect(now.getAllByRole("listitem").map((row) => row.textContent)).toEqual([
      "오류오류 난 교회빈 행사 · AI_FAILED · 3번POST /operator/events/{eventId}/groups/auto  GroupAutoAssign.ask:21050분 전",
      "멈춤박*은조직 만들기 전10분 전",
      "멈춤멈춘 교회신청서 만들기 전30분 전",
    ]);

    fireEvent.click(screen.getByRole("button", { name: "조직 만들기 전 2" }));
    expect(screen.getByText("이*래")).toBeInTheDocument();
    expect(names()).toEqual([]);
  });

  it("opens what an organization did, with the long gaps", async () => {
    open([space("사랑교회", [])]);
    const steps: WatchStep[] = [
      { at: "2026-12-24T05:00:00Z", kind: "SPACE_CREATED", eventName: null, detail: null },
      { at: "2026-12-24T05:05:00Z", kind: "EVENT_CREATED", eventName: "캠프", detail: null },
      { at: "2026-12-24T05:31:00Z", kind: "EVENT_FEATURE_ENABLED", eventName: "캠프", detail: "rooms" },
      { at: "2026-12-25T01:00:00Z", kind: "AI", eventName: "캠프", detail: "SCHEDULE_DRAFT" },
    ];
    server.use(
      http.get(`${PATH}/spaces/:id/activity`, ({ request }) =>
        request.headers.get("X-Watch-Key") === "secret" ? HttpResponse.json({ steps }) : problem(404, "RESOURCE_NOT_FOUND"),
      ),
    );
    fireEvent.click(await screen.findByRole("button", { name: "사랑교회", expanded: false }));
    await screen.findByText("조직 만듦");
    const card = screen.getByText("조직 만듦").closest("ol") as HTMLElement;
    expect(within(card).getAllByRole("listitem").map((row) => row.textContent)).toEqual([
      "12월 24일14:00조직 만듦",
      "14:05행사 만듦 캠프",
      "26분 뒤14:31숙소 켬 캠프",
      "12월 25일10:00AI 일정표 만들기 캠프",
    ]);
  });

  it("adds up AI by feature, and names the features nobody turned on", async () => {
    open([], {
      ai: [
        { feature: "SCHEDULE_DRAFT", calls: 2, costUsd: 0.3 },
        { feature: "NEW_ONE", calls: 1, costUsd: 0.02 },
      ],
      features: [{ feature: "rooms", events: 4 }],
    });
    const ai = within(await screen.findByRole("region", { name: "이번 달 AI 약 $0.32" }));
    expect(ai.getAllByRole("listitem").map((row) => row.textContent)).toEqual(["일정표 만들기2번 · $0.30", "NEW_ONE1번 · $0.02"]);
    const features = within(screen.getByRole("region", { name: "켠 기능" })).getAllByRole("listitem");
    expect(features).toHaveLength(10);
    expect(features[0]).toHaveTextContent("숙소행사 4개");
    expect(features[1]).toHaveTextContent("행사 0개");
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
