import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it } from "vitest";
import { App } from "../App";
import type { Ride, RideParticipant } from "../api/rides";
import { login } from "../api/session";
import { localEvent, localUsers } from "../mocks/fixtures/seed";
import { setLifecycle } from "../mocks/operatorStore";
import { server } from "../mocks/server";

const EVENT = localEvent.eventId;
const WAIT = { timeout: 4000 };
const base = `/api/v1/operator/events/${EVENT}`;

/** A tiny ride server for this screen (api.md "차량"): board, create, assign, publish. */
let rides: Ride[];
let people: RideParticipant[];
let version: number;
let published: Record<string, string | null> | null;
let publishBodies: Record<string, unknown>[];

function person(name: string, transport: [string, string] | null, wantsRide: boolean): RideParticipant {
  return {
    participantId: `p-${name}`,
    applicationId: null,
    name,
    cohort: "94",
    transport: transport ? { optionId: transport[0], label: transport[1] } : null,
    wantsRide,
    group: name === "가람" || name === "나래" ? { groupId: "g1", name: "1조" } : null,
    draftGroupId: null,
    rideId: null,
    publishedRideId: null,
  };
}

function board() {
  const counted = rides.map((ride) => {
    const memberCount = people.filter((p) => p.rideId === ride.rideId).length;
    return {
      ...ride,
      memberCount,
      warnings: ride.capacity !== null && memberCount > ride.capacity ? [{ code: "OVER_CAPACITY", count: memberCount, capacity: ride.capacity }] : [],
    };
  });
  const changed = people.filter((p) => (published?.[p.participantId] ?? null) !== p.rideId).length;
  return {
    eventStatus: "ACTIVE",
    boardVersion: version,
    transportAsked: true,
    rides: counted,
    participants: people.map((p) => ({ ...p, publishedRideId: published?.[p.participantId] ?? null })),
    withdrawn: [],
    publication: {
      lastPublishedAt: published ? "2027-01-20T09:00:00Z" : null,
      lastPublishedByDisplayName: published ? "Owner" : null,
      activeCount: people.length,
      eligibleCount: people.filter((p) => p.wantsRide).length,
      assignedCount: people.filter((p) => p.rideId).length,
      unassignedCount: people.filter((p) => p.wantsRide && !p.rideId).length,
      changedParticipantCount: changed,
      rideChanges: published ? 0 : rides.length,
      hasUnpublishedChanges: changed > 0 || (!published && rides.length > 0),
    },
    groups: [{ groupId: "g1", name: "1조", sortOrder: 0 }],
    days: [
      { day: 1, date: "2027-01-22" },
      { day: 2, date: "2027-01-23" },
    ],
  };
}

function handlers() {
  return [
    http.get(`${base}/ride-board`, () => HttpResponse.json(board())),
    http.post(`${base}/rides`, async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>;
      const ride: Ride = {
        rideId: `v${rides.length + 1}`,
        name: String(body.name),
        meetingPoint: (body.meetingPoint as string | null) ?? null,
        departureDay: (body.departureDay as number | null) ?? null,
        departureTime: (body.departureTime as string | null) ?? null,
        capacity: (body.capacity as number | null) ?? null,
        driverNote: (body.driverNote as string | null) ?? null,
        sortOrder: rides.length,
        version: 0,
        memberCount: 0,
        warnings: [],
      };
      rides.push(ride);
      version += 1;
      return HttpResponse.json({ ride, boardVersion: version }, { status: 201 });
    }),
    http.post(`${base}/ride-assignments`, async ({ request }) => {
      const body = (await request.json()) as { changes: { participantId: string; toRideId: string | null }[] };
      for (const change of body.changes) {
        const target = people.find((p) => p.participantId === change.participantId)!;
        target.rideId = change.toRideId;
      }
      version += 1;
      const touched = board().rides.filter((ride) => body.changes.some((change) => change.toRideId === ride.rideId));
      return HttpResponse.json({ changed: body.changes.length, alreadyApplied: 0, boardVersion: version, rides: touched });
    }),
    http.post(`${base}/rides/publish`, async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>;
      publishBodies.push(body);
      const unassigned = people.filter((p) => p.wantsRide && !p.rideId).length;
      if (unassigned > 0 && !body.confirmUnassigned) {
        return HttpResponse.json({ code: "CONFIRMATION_REQUIRED", status: 409, unassignedCount: unassigned }, { status: 409, headers: { "Content-Type": "application/problem+json" } });
      }
      published = Object.fromEntries(people.map((p) => [p.participantId, p.rideId]));
      return HttpResponse.json({
        result: "PUBLISHED",
        publishedAt: "2027-01-20T09:00:00Z",
        boardVersion: version,
        assignedCount: people.filter((p) => p.rideId).length,
        unassignedCount: unassigned,
        changedParticipantCount: people.filter((p) => p.rideId).length,
        ridesWithWarnings: 0,
        notifiedCount: people.filter((p) => p.rideId).length,
      });
    }),
  ];
}

async function open() {
  setLifecycle(EVENT, "ACTIVE", 2);
  await login({ userId: localUsers[0].userId });
  render(
    <MemoryRouter initialEntries={[`/events/${EVENT}/rides`]}>
      <App />
    </MemoryRouter>,
  );
  await screen.findByText(/^배정 \d/, {}, WAIT);
}

async function settled() {
  await waitFor(() => expect(screen.getByRole("button", { name: "참가자에게 공개" })).toBeEnabled(), { timeout: 8000 });
}

describe("차량 (DEC-118)", () => {
  beforeEach(() => {
    rides = [];
    version = 0;
    published = null;
    publishBodies = [];
    people = [
      person("가람", ["opt_group", "단체 이동 차량"], true),
      person("나래", ["opt_group", "단체 이동 차량"], true),
      person("다솜", ["opt_car", "자차 (직접 운전)"], false),
    ];
    server.use(...handlers());
  });

  it("lists the people who need a ride, makes a vehicle and puts a group in it", async () => {
    await open();
    expect(screen.getByText("배정 0 · 미배정 2")).toBeInTheDocument();
    const pool = screen.getByRole("list", { name: "미배정 참가자" });
    expect(within(pool).getByText("94 가람")).toBeInTheDocument();
    expect(within(pool).queryByText("94 다솜")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "차량 추가" }));
    const form = screen.getByRole("form", { name: "차량 추가" });
    expect(within(form).getByDisplayValue("1호차")).toBeInTheDocument();
    fireEvent.change(within(form).getByLabelText("탑승 장소 (참가자에게 보여요)"), { target: { value: "교회 앞" } });
    fireEvent.change(within(form).getByLabelText("출발 시각"), { target: { value: "07:30" } });
    fireEvent.change(within(form).getByLabelText("정원"), { target: { value: "1" } });
    fireEvent.click(within(form).getByRole("button", { name: "추가" }));
    expect(await screen.findByText("1호차를 만들었어요.", {}, WAIT)).toBeInTheDocument();
    expect(screen.getByText("1/22 07:30 출발 · 교회 앞")).toBeInTheDocument();
    await settled();

    const batch = screen.getByRole("region", { name: "조 단위로 태우기" });
    fireEvent.click(within(batch).getByRole("combobox", { name: "조" }));
    fireEvent.click(await screen.findByRole("option", { name: "1조 (2명)" }));
    fireEvent.click(within(batch).getByRole("combobox", { name: "차량" }));
    fireEvent.click(await screen.findByRole("option", { name: "1호차 (0/1명)" }));
    fireEvent.click(within(batch).getByRole("button", { name: "1조 2명 태우기" }));
    expect(await screen.findByText("1조 2명을 1호차에 태웠어요. 정원 1명을 넘었어요.", {}, WAIT)).toBeInTheDocument();
    expect(screen.getByText("정원 1명을 넘었어요")).toBeInTheDocument();
    expect(screen.getByText("배정 2 · 미배정 0")).toBeInTheDocument();
  });

  it("shows the empty-name message on the screen instead of the browser bubble", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: "차량 추가" }));
    const form = screen.getByRole("form", { name: "차량 추가" });
    expect(form).toHaveAttribute("novalidate");
    fireEvent.change(within(form).getByLabelText("차량 이름"), { target: { value: " " } });
    fireEvent.click(within(form).getByRole("button", { name: "추가" }));
    expect(await within(form).findByRole("alert")).toHaveTextContent("차량 이름은 1–50자로 써 주세요.");
  });

  it("asks before publishing with people who need a ride and have none", async () => {
    rides = [{ rideId: "v1", name: "1호차", meetingPoint: null, departureDay: null, departureTime: null, capacity: null, driverNote: "기사 김", sortOrder: 0, version: 0, memberCount: 0, warnings: [] }];
    people[0].rideId = "v1";
    await open();
    expect(screen.getByText("기사 김")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "참가자에게 공개" }));
    const first = await screen.findByRole("dialog", { name: "참가자에게 차량을 공개할까요?" });
    fireEvent.click(within(first).getByRole("button", { name: "공개" }));
    const confirm = await screen.findByRole("dialog", { name: "미배정 1명을 두고 공개할까요?" }, WAIT);
    // The title turns as soon as the 409 answers, while the board is still read again; until then the button is
    // loading and ignores a press. Press it once it is ready.
    const go = within(confirm).getByRole("button", { name: "확인하고 공개" });
    await waitFor(() => expect(go).not.toHaveAttribute("aria-busy"), WAIT);
    fireEvent.click(go);
    expect(await screen.findByText(/참가자에게 차량을 공개했어요/, {}, WAIT)).toBeInTheDocument();
    expect(publishBodies.map((body) => body.confirmUnassigned)).toEqual([false, true]);
    expect(publishBodies[1].notify).toBe(true);
  });
});
