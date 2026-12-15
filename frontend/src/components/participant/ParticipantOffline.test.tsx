import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../../App";
import { queryKeys } from "../../api/queryKeys";
import { localEvent } from "../../mocks/fixtures/seed";
import { participantCardHandlers, UPDATES } from "../../mocks/participantHomeTestHandlers";
import { server } from "../../mocks/server";
import { keepUntil, lastEvent, restoreOfflineSnapshot } from "./offlineSnapshot";
import { lastSeenText } from "./participantFeed";

const EVENT = localEvent.eventId;
const SNAPSHOT_KEY = "scene.participant.offline.v1";
const WAIT = { timeout: 4000 };

const SCHEDULE = {
  status: "PUBLISHED",
  publishedAt: "2027-01-22T05:00:00Z",
  timeZone: "Asia/Seoul",
  serverTime: UPDATES.serverTime,
  days: [{ day: 1, date: "2027-01-22", dayLabel: "1월 22일 (금)" }],
  items: [
    {
      itemId: "item-1",
      day: 1,
      date: "2027-01-22",
      startTime: "19:30",
      endTime: "21:00",
      endsNextDay: false,
      startsAt: "2027-01-22T19:30:00+09:00",
      endsAt: "2027-01-22T21:00:00+09:00",
      title: "저녁 집회",
      place: "대강당",
      description: null,
      category: "WORSHIP",
      slotId: null,
      sortOrder: 0,
      leadersOnly: false,
      change: null,
    },
  ],
  removedItems: [],
};

const NOTICE = {
  noticeId: "notice-1",
  title: "버스는 7시에 출발해요",
  bodyPreview: "정문 앞",
  important: true,
  pinned: false,
  leadersOnly: false,
  publishedAt: "2027-01-22T04:00:00Z",
  editedAt: null,
  unread: false,
};

function online(participantId = "person-1", name = "김") {
  return [
    http.get("/api/v1/participant/me", () => HttpResponse.json({ participantId, eventId: EVENT, spaceId: "space-1", name })),
    http.get("/api/v1/participant/schedule", () => HttpResponse.json(SCHEDULE)),
    http.get("/api/v1/participant/notices", () => HttpResponse.json({ items: [NOTICE], nextBefore: null })),
    http.get("/api/v1/participant/check-in", () =>
      HttpResponse.json({ status: "AVAILABLE", code: "SCENE-CI1.offline-test", checkedIn: false, checkedInAt: null }),
    ),
    ...participantCardHandlers(),
  ];
}

/** Every request fails as with no connection. */
const offline = http.all("/api/*", () => HttpResponse.error());

function openApp(path = `/participate/${EVENT}`) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

function saved(): { participantId: string; entries: { key: unknown[] }[] } | null {
  const raw = localStorage.getItem(SNAPSHOT_KEY);
  return raw ? JSON.parse(raw) : null;
}

async function visitOnline(participantId?: string, name?: string) {
  server.use(...online(participantId, name));
  const view = openApp();
  expect(await screen.findByText("버스는 7시에 출발해요", undefined, WAIT)).toBeInTheDocument();
  expect(await screen.findByRole("img", { name: /QR/ }, WAIT)).toBeInTheDocument();
  await waitFor(() => expect(saved()?.entries.length).toBeGreaterThanOrEqual(4), WAIT);
  view.unmount();
}

describe("participant offline view (B6 #549)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("opens the last home, schedule, notices and QR when the server cannot be reached", async () => {
    await visitOnline();
    server.resetHandlers();
    server.use(offline);
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    openApp();
    expect(await screen.findByText("2027 청년부 겨울수련회", undefined, WAIT)).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(/^연결이 끊겼어요 · 마지막 갱신 /);
    expect(screen.getByText("버스는 7시에 출발해요")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /QR/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: "일정" }));
    expect(await screen.findByText("저녁 집회")).toBeInTheDocument();
  });

  it("opens the saved screen when the server behind the tunnel answers 5xx, but not on 401", async () => {
    await visitOnline();
    server.resetHandlers();
    server.use(http.all("/api/*", () => new HttpResponse("<html>bad gateway</html>", { status: 502 })));
    const view = openApp();
    expect(await screen.findByText("버스는 7시에 출발해요", undefined, WAIT)).toBeInTheDocument();
    view.unmount();
    server.resetHandlers();
    server.use(http.all("/api/*", () => HttpResponse.json({ code: "AUTHENTICATION_REQUIRED", status: 401 }, { status: 401 })));
    openApp();
    expect(await screen.findByRole("heading", { name: "들어가기" }, WAIT)).toBeInTheDocument();
    expect(screen.queryByText("버스는 7시에 출발해요")).not.toBeInTheDocument();
  });

  it("keeps only what the participant sees: home, schedule, notices and QR, not 내 조·숙소·내 정보", async () => {
    await visitOnline();
    const keys = saved()!.entries.map((entry) => String(entry.key[1]));
    expect(new Set(keys)).toEqual(new Set(["home", "schedule", "notices", "check-in"]));
  });

  it("removes the saved copy on logout", async () => {
    server.use(http.post("/api/v1/participant/auth/logout", () => new HttpResponse(null, { status: 204 })), ...online());
    openApp(`/participate/${EVENT}/me`);
    fireEvent.click(await screen.findByRole("button", { name: "로그아웃" }, WAIT));
    expect(await screen.findByText("나갔어요")).toBeInTheDocument();
    expect(saved()).toBeNull();
  });

  it("removes the saved copy when logout cannot reach the server", async () => {
    await visitOnline();
    server.use(http.post("/api/v1/participant/auth/logout", () => HttpResponse.error()), ...online());
    openApp(`/participate/${EVENT}/me`);
    // The open screen saves again first; the failed logout must still leave nothing behind.
    await waitFor(() => expect(saved()).not.toBeNull(), WAIT);
    fireEvent.click(await screen.findByRole("button", { name: "로그아웃" }, WAIT));
    expect(await screen.findByText("나가지 못했어요. 잠시 후 다시 시도해 주세요.", undefined, WAIT)).toBeInTheDocument();
    expect(saved()).toBeNull();
  });

  it("removes the saved copy when the session is lost", async () => {
    await visitOnline();
    server.use(
      http.get("/api/v1/participant/home", () => HttpResponse.json({ code: "AUTHENTICATION_REQUIRED", status: 401 }, { status: 401 })),
      ...online(),
    );
    openApp();
    expect(await screen.findByRole("heading", { name: "들어가기" }, WAIT)).toBeInTheDocument();
    expect(saved()).toBeNull();
  });

  it("drops another participant's copy when someone else is signed in on the phone", async () => {
    await visitOnline("person-1", "김");
    server.resetHandlers();
    await visitOnline("person-2", "이");
    expect(saved()?.participantId).toBe("person-2");
  });

  it("does not open the copy of another event, and asks for the address without one", async () => {
    await visitOnline();
    server.resetHandlers();
    server.use(offline);
    openApp("/participate/other-event");
    expect(await screen.findByText("불러오지 못했어요", undefined, WAIT)).toBeInTheDocument();
    expect(lastEvent()).toBe(EVENT);
  });

  it("opens the saved home from the short address /e/{code} with no connection (#669)", async () => {
    const CODE = "K7Q2MX";
    const entry = http.get("/api/v1/public/entries/:code", () => HttpResponse.json({ eventId: EVENT, formId: null }));
    // Online once: the phone learns the code's event and saves the home.
    server.use(entry, ...online());
    const first = openApp(`/e/${CODE}`);
    expect(await screen.findByText("버스는 7시에 출발해요", undefined, WAIT)).toBeInTheDocument();
    await waitFor(() => expect(saved()?.entries.length).toBeGreaterThanOrEqual(4), WAIT);
    first.unmount();
    server.resetHandlers();
    server.use(offline);
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const second = openApp(`/e/${CODE}`);
    expect(await screen.findByText("버스는 7시에 출발해요", undefined, WAIT)).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(/^연결이 끊겼어요 · 마지막 갱신 /);
    second.unmount();
    // A code this phone never resolved does not guess an event.
    openApp("/e/ZZZZZZ");
    expect(await screen.findByRole("heading", { name: "열지 못했어요" }, WAIT)).toBeInTheDocument();
  });

  it("sends the home-screen start address to the event this phone opened last", async () => {
    await visitOnline();
    server.use(...online());
    openApp("/participate/");
    expect(await screen.findByText("버스는 7시에 출발해요", undefined, WAIT)).toBeInTheDocument();
  });

  it("offers Kakao and the event code at the start address when no event was opened", () => {
    localStorage.removeItem("scene.participant.lastEvent");
    openApp("/participate/");
    expect(screen.getByRole("link", { name: "카카오로 들어가기" })).toHaveAttribute("href", "/api/v1/public/kakao");
    expect(screen.getByLabelText("행사 코드")).toBeInTheDocument();
  });

  it("reads everything again once the server answers after a restored screen", async () => {
    await visitOnline();
    server.resetHandlers();
    let failing = true;
    let homeReads = 0;
    server.use(
      http.all("/api/*", () => (failing ? HttpResponse.error() : undefined)),
      http.get("/api/v1/participant/home", () => {
        homeReads += 1;
        return undefined;
      }),
      ...online(),
    );
    // Handlers given first win: the failing one answers until `failing` is false.
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    openApp();
    expect(await screen.findByText(/^연결이 끊겼어요/, undefined, WAIT)).toBeInTheDocument();
    failing = false;
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
    await act(async () => {
      window.dispatchEvent(new Event("online"));
    });
    await waitFor(() => expect(screen.queryByRole("status")).not.toBeInTheDocument(), WAIT);
    await waitFor(() => expect(homeReads).toBeGreaterThan(0), WAIT);
  });
});

describe("offline copy rules", () => {
  it("expires with the participant session: 0:00 Seoul on the 8th day after the end date", () => {
    expect(new Date(keepUntil("2027-01-24")!).toISOString()).toBe("2027-01-31T15:00:00.000Z");
    expect(keepUntil(null)).toBeNull();
  });

  it("does not restore an expired copy and removes it", async () => {
    await visitOnline();
    const client = new QueryClient();
    expect(restoreOfflineSnapshot(client, EVENT, Date.parse("2027-01-31T14:59:00Z"))).not.toBeNull();
    expect(client.getQueryData(queryKeys.participantSchedule(EVENT))).toBeDefined();
    expect(restoreOfflineSnapshot(new QueryClient(), EVENT, Date.parse("2027-01-31T15:00:00Z"))).toBeNull();
    expect(saved()).toBeNull();
  });

  it("shows the day with the time when the copy is from an earlier day", () => {
    const at = Date.parse("2027-01-22T10:05:00Z");
    expect(lastSeenText(at, Date.parse("2027-01-22T12:00:00Z"))).toBe("19:05");
    expect(lastSeenText(at, Date.parse("2027-01-23T01:00:00Z"))).toBe("1/22 19:05");
  });
});
