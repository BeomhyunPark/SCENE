import { fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import { http, HttpResponse, type JsonBodyType } from "msw";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { App } from "../../App";
import { parseParticipantRooms } from "../../api/participantRooms";
import { queryKeys } from "../../api/queryKeys";
import { localEvent } from "../../mocks/fixtures/seed";
import { participantHomeHandlers } from "../../mocks/participantHomeTestHandlers";
import { server } from "../../mocks/server";
import { startOfflineSaving } from "./offlineSnapshot";

/**
 * DEC-110: 내 조·숙소 open after the arrival check-in. Before it the home shows one line; a leader sees
 * their group but not the room; a check-in seen on the QR card opens them without a page reload.
 */
const EVENT = localEvent.eventId;
const SNAPSHOT_KEY = "scene.participant.offline.v1";

const GROUP_LOCKED = { status: "BEFORE_CHECK_IN", publishedAt: null, group: null, leader: false, rosterVisible: false, members: null, leaderView: null };
const ROOMS_LOCKED = { status: "BEFORE_CHECK_IN", publishedAt: null, rosterScope: "ALL", notLodging: false, myRoom: null, rooms: null };
const GROUP_OPEN = {
  status: "ASSIGNED",
  publishedAt: "2027-01-20T00:00:00Z",
  group: { name: "3조", leaders: [{ name: "김조장" }] },
  leader: false,
  rosterVisible: false,
  members: null,
  leaderView: null,
};
const ROOMS_OPEN = {
  status: "ASSIGNED",
  publishedAt: "2027-01-20T00:00:00Z",
  rosterScope: "MY_ROOM",
  notLodging: false,
  myRoom: { roomId: "r1", name: "301호", locationNote: "본관 3층", genderLabel: null, members: null },
  rooms: null,
};
const LEADER_BEFORE = {
  status: "ASSIGNED",
  publishedAt: "2027-01-20T00:00:00Z",
  group: { name: "3조", leaders: [{ name: "김" }] },
  leader: true,
  rosterVisible: true,
  members: [{ name: "김", cohort: "94", gender: null, leader: true, me: true }],
  leaderView: { activeCount: 1, checkedInCount: 0, slots: null, members: [] },
};

function checkIn(checkedIn: boolean) {
  return { status: "AVAILABLE", code: "SCENE-CI1.reveal-test", checkedIn, checkedInAt: checkedIn ? "2027-01-22T01:00:00Z" : null };
}

function participant({ group, rooms, checkedIn }: { group: () => JsonBodyType; rooms: () => JsonBodyType; checkedIn: () => boolean }) {
  server.use(...participantHomeHandlers());
  server.use(
    http.get("/api/v1/participant/me", () => HttpResponse.json({ participantId: "person-1", eventId: EVENT, spaceId: "space-1", name: "김" })),
    http.get("/api/v1/participant/check-in", () => HttpResponse.json(checkIn(checkedIn()))),
    http.get("/api/v1/participant/group", () => HttpResponse.json(group())),
    http.get("/api/v1/participant/rooms", () => HttpResponse.json(rooms())),
  );
}

function openApp(path = `/participate/${EVENT}`) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

function cardTitles() {
  return screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);
}

describe("내 조·숙소 before the arrival check-in (DEC-110)", () => {
  it("shows one line for both before check-in and no room card", async () => {
    participant({ group: () => GROUP_LOCKED, rooms: () => ROOMS_LOCKED, checkedIn: () => false });
    openApp();
    expect(await screen.findByText("도착 체크인을 하면 조와 숙소를 알려 드려요.")).toBeInTheDocument();
    expect(cardTitles()).toContain("조·숙소");
    expect(cardTitles()).not.toContain("숙소");
    expect(cardTitles()).not.toContain("내 조");
    expect(screen.queryByRole("link", { name: "내 조 자세히 보기" })).not.toBeInTheDocument();
  });

  it("shows a leader their group, and the room line on its own card", async () => {
    participant({ group: () => LEADER_BEFORE, rooms: () => ROOMS_LOCKED, checkedIn: () => false });
    openApp();
    const group = await screen.findByRole("region", { name: "내 조" });
    expect(await within(group).findByText("3조")).toBeInTheDocument();
    const room = await screen.findByRole("region", { name: "숙소" });
    expect(within(room).getByText("도착 체크인을 하면 숙소를 알려 드려요.")).toBeInTheDocument();
    expect(screen.queryByText("도착 체크인을 하면 조와 숙소를 알려 드려요.")).not.toBeInTheDocument();
  });

  it("opens 내 조 and 숙소 when the QR card sees the check-in, without reloading the page", async () => {
    let arrived = false;
    participant({ group: () => (arrived ? GROUP_OPEN : GROUP_LOCKED), rooms: () => (arrived ? ROOMS_OPEN : ROOMS_LOCKED), checkedIn: () => arrived });
    openApp();
    expect(await screen.findByText("도착 체크인을 하면 조와 숙소를 알려 드려요.")).toBeInTheDocument();

    arrived = true;
    const qr = screen.getByRole("region", { name: "도착 QR" });
    fireEvent.click(within(qr).getByRole("button", { name: "새로 고침" }));
    expect(await screen.findByText("도착 확인됨")).toBeInTheDocument();
    const group = await screen.findByRole("region", { name: "내 조" });
    expect(await within(group).findByText("3조")).toBeInTheDocument();
    const room = await screen.findByRole("region", { name: "숙소" });
    expect(await within(room).findByText("301호")).toBeInTheDocument();
  });

  it("shows the line on the 내 조 tab and the 숙소 screen", async () => {
    participant({ group: () => GROUP_LOCKED, rooms: () => ROOMS_LOCKED, checkedIn: () => false });
    const view = openApp(`/participate/${EVENT}/group`);
    expect(await screen.findByText("도착 체크인을 하면 조를 알려 드려요.")).toBeInTheDocument();
    view.unmount();
    openApp(`/participate/${EVENT}/rooms`);
    expect(await screen.findByText("도착 체크인을 하면 숙소를 알려 드려요.")).toBeInTheDocument();
  });

  it("reads BEFORE_CHECK_IN rooms with nothing else, even if the server sent more", () => {
    const parsed = parseParticipantRooms({ ...ROOMS_OPEN, status: "BEFORE_CHECK_IN", notLodging: true });
    expect(parsed).toEqual({ status: "BEFORE_CHECK_IN", publishedAt: null, rosterScope: "MY_ROOM", notLodging: true, myRoom: null, rooms: null });
  });

  it("never keeps 내 조 or 숙소 in the phone's offline copy", () => {
    const client = new QueryClient();
    client.setQueryData(queryKeys.participantHome(EVENT), { event: { endDate: "2099-01-01" } });
    client.setQueryData(queryKeys.participantGroup(EVENT), GROUP_OPEN);
    client.setQueryData(queryKeys.participantRooms(EVENT), ROOMS_OPEN);
    const stop = startOfflineSaving(client, { participantId: "person-1", eventId: EVENT, spaceId: "space-1", name: "김", pinChangeRequired: false }, EVENT);
    stop();
    const raw = localStorage.getItem(SNAPSHOT_KEY) ?? "";
    expect(raw).toContain(JSON.stringify(queryKeys.participantHome(EVENT)));
    expect(raw).not.toContain("3조");
    expect(raw).not.toContain("301호");
  });
});
