import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it } from "vitest";
import { App } from "../App";
import type { Ride, RideBoard, RideLane, RideParticipant } from "../api/rides";
import type { EventType } from "../api/events";
import { login } from "../api/session";
import { localEvent, localUsers } from "../mocks/fixtures/seed";
import { eventById, setLifecycle } from "../mocks/operatorStore";
import { server } from "../mocks/server";

const EVENT = localEvent.eventId;
const WAIT = { timeout: 4000 };
const base = `/api/v1/operator/events/${EVENT}`;

/** A tiny ride server for this screen (api.md "차량"): board per lane (DEC-134), create, assign, publish. */
let rides: Ride[];
let people: RideParticipant[];
/** Rides of lanes other than 갈 때 차량: `${participantId}|${leg}:${kind}` → ride id. */
let others: Map<string, string>;
let version: number;
let published: Record<string, string | null> | null;
let publishBodies: Record<string, unknown>[];
let boardQueries: string[];
/** Whether the 조 are published, and the working copy's 조 (GROUP_WRITE only). */
let published1: boolean;
let draftGroups: RideBoard["draftGroups"];

const key = (lane: RideLane) => `${lane.leg}:${lane.kind}`;
const DEFAULT = "OUTBOUND:VEHICLE";

function laneOf(url: URL | Record<string, unknown>): RideLane {
  const get = (name: string) => (url instanceof URL ? url.searchParams.get(name) : url[name]);
  return { leg: get("leg") === "RETURN" ? "RETURN" : "OUTBOUND", kind: get("kind") === "FLIGHT" ? "FLIGHT" : "VEHICLE" };
}

function rideOf(person: RideParticipant, lane: RideLane): string | null {
  return key(lane) === DEFAULT ? person.rideId : (others.get(`${person.participantId}|${key(lane)}`) ?? null);
}

function vehicle(rideId: string, name: string, more: Partial<Ride> = {}): Ride {
  return {
    rideId,
    leg: "OUTBOUND",
    kind: "VEHICLE",
    name,
    meetingPoint: null,
    departureDay: null,
    departureTime: null,
    arrivalPoint: null,
    arrivalDay: null,
    arrivalTime: null,
    capacity: null,
    driverNote: null,
    sortOrder: 0,
    version: 0,
    carpool: false,
    memberCount: 0,
    warnings: [],
    leadParticipantId: null,
    ...more,
  };
}

function person(name: string, transport: [string, string] | null, wantsRide: boolean): RideParticipant {
  return {
    participantId: `p-${name}`,
    applicationId: null,
    name,
    cohort: "94",
    transport: transport ? { optionId: transport[0], label: transport[1] } : null,
    gender: name === "가람" ? { optionId: "opt_male", label: "남성" } : { optionId: "opt_female", label: "여성" },
    wantsRide,
    wantsCarpool: false,
    carpoolArea: null,
    group: name === "가람" || name === "나래" ? { groupId: "g1", name: "1조" } : null,
    draftGroupId: null,
    rideId: null,
    publishedRideId: null,
  };
}

function board(lane: RideLane = { leg: "OUTBOUND", kind: "VEHICLE" }) {
  const here = rides.filter((ride) => key(ride) === key(lane));
  const counted = here.map((ride) => {
    const memberCount = people.filter((p) => rideOf(p, lane) === ride.rideId).length;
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
    participants: people.map((p) => ({ ...p, rideId: rideOf(p, lane), publishedRideId: published?.[p.participantId] ?? null })),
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
    groups: published1 ? [{ groupId: "g1", name: "1조", sortOrder: 0 }] : [],
    draftGroups,
    days: [
      { day: 1, date: "2027-01-22" },
      { day: 2, date: "2027-01-23" },
    ],
    leg: lane.leg,
    kind: lane.kind,
    lanes: [...new Set(rides.map((ride) => key(ride)))].map((value) => {
      const [leg, kind] = value.split(":");
      const count = rides.filter((ride) => key(ride) === value).length;
      const lane = { leg, kind } as RideLane;
      const needs = people.filter((p) => kind === "FLIGHT" || p.wantsRide);
      const assigned = people.filter((p) => rideOf(p, lane) !== null).length;
      const unassigned = needs.filter((p) => rideOf(p, lane) === null).length;
      return { leg, kind, rideCount: count, eligibleCount: needs.length, assignedCount: assigned, unassignedCount: unassigned };
    }),
  };
}

function handlers() {
  return [
    http.get(`${base}/ride-board`, ({ request }) => {
      const url = new URL(request.url);
      boardQueries.push(url.search);
      return HttpResponse.json(board(laneOf(url)));
    }),
    http.post(`${base}/rides`, async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>;
      const ride: Ride = {
        rideId: `v${rides.length + 1}`,
        ...laneOf(body),
        name: String(body.name),
        meetingPoint: (body.meetingPoint as string | null) ?? null,
        departureDay: (body.departureDay as number | null) ?? null,
        departureTime: (body.departureTime as string | null) ?? null,
        arrivalPoint: (body.arrivalPoint as string | null) ?? null,
        arrivalDay: (body.arrivalDay as number | null) ?? null,
        arrivalTime: (body.arrivalTime as string | null) ?? null,
        capacity: (body.capacity as number | null) ?? null,
        driverNote: (body.driverNote as string | null) ?? null,
        sortOrder: rides.length,
        version: 0,
        carpool: false,
        memberCount: 0,
        warnings: [],
        leadParticipantId: null,
      };
      rides.push(ride);
      version += 1;
      return HttpResponse.json({ ride, boardVersion: version }, { status: 201 });
    }),
    http.post(`${base}/ride-assignments`, async ({ request }) => {
      const body = (await request.json()) as { leg?: string; kind?: string; changes: { participantId: string; toRideId: string | null }[] };
      const lane = laneOf(body);
      for (const change of body.changes) {
        const target = people.find((p) => p.participantId === change.participantId)!;
        if (key(lane) === DEFAULT) target.rideId = change.toRideId;
        else if (change.toRideId) others.set(`${target.participantId}|${key(lane)}`, change.toRideId);
        else others.delete(`${target.participantId}|${key(lane)}`);
      }
      version += 1;
      const touched = board(lane).rides.filter((ride) => body.changes.some((change) => change.toRideId === ride.rideId));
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

async function open(type: EventType | null = null) {
  setLifecycle(EVENT, "ACTIVE", 2);
  eventById(EVENT)!.eventType = type;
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

/** A vehicle in the bar of picked people: pressing it puts them in. */
function target(name: string) {
  return within(screen.getByRole("group", { name: /^보낼/ })).getByRole("button", { name });
}

describe("차량 (DEC-118)", () => {
  beforeEach(() => {
    rides = [];
    others = new Map();
    boardQueries = [];
    published1 = true;
    draftGroups = [];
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
    const pool = screen.getByRole("group", { name: "미배정 참가자" });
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

    fireEvent.click(within(pool).getByRole("checkbox", { name: "1조 2명 고르기" }));
    // One seat for two people: the vehicle cannot be pressed (DEC-166).
    expect(target("1호차 0/1")).toBeDisabled();
    fireEvent.click(within(pool).getByRole("checkbox", { name: "94 나래 고르기" }));
    fireEvent.click(target("1호차 0/1"));
    expect(await screen.findByText("1명을 1호차에 태웠어요.", {}, WAIT)).toBeInTheDocument();
    await settled();
    // The 조 is split now: 1 of its 2 people on each side.
    const card = screen.getByRole("article", { name: "1호차" });
    expect(within(card).getByRole("region", { name: "1조" })).toHaveTextContent("1/2명");
    expect(within(pool).getByRole("region", { name: "1조" })).toHaveTextContent("1/2명남 0 여 1");

    rides[0].capacity = 2;
    fireEvent.click(within(pool).getByRole("checkbox", { name: "1조 1명 고르기" }));
    fireEvent.click(within(card).getByRole("checkbox", { name: "1호차 전체 선택" }));
    fireEvent.click(screen.getByRole("button", { name: "미배정으로 빼기" }));
    expect(await screen.findByText("1명을 미배정으로 뺐어요.", {}, WAIT)).toBeInTheDocument();
    await waitFor(() => expect(within(card).getByText("0/2명")).toBeInTheDocument(), WAIT);
    fireEvent.click(within(pool).getByRole("checkbox", { name: "1조 2명 고르기" }));
    fireEvent.click(target("1호차 0/2"));
    expect(await screen.findByText("2명을 1호차에 태웠어요.", {}, WAIT)).toBeInTheDocument();
    expect(screen.getByText("배정 2 · 미배정 0")).toBeInTheDocument();
  });

  it("seats someone waiting for a 카풀 in the car of a driver who offers seats (DEC-170)", async () => {
    const rider = (name: string, area: string | null): RideParticipant => ({ ...person(name, ["opt_ride", "카풀 (다른 사람 차를 타요)"], true), wantsCarpool: true, carpoolArea: area });
    people.push(rider("라온", "망원동"), rider("마루", null));
    rides = [vehicle("v1", "1호차"), vehicle("p-다솜", "94 다솜 차", { carpool: true, meetingPoint: "합정동", driverNote: "망원동 들러요", capacity: 1 })];
    await open();
    const pool = screen.getByRole("group", { name: "미배정 참가자" });
    const waiting = within(pool).getByRole("region", { name: "카풀 희망" });
    expect(waiting).toHaveTextContent("94 라온 (여성)망원동");
    expect(waiting).toHaveTextContent("94 마루 (여성)동네 없음");
    expect(screen.getByRole("heading", { name: "갈 때 · 차량 1대" })).toBeInTheDocument();
    const car = within(screen.getByRole("region", { name: "카풀 가능 차량" })).getByRole("article", { name: "94 다솜 차" });
    expect(car).toHaveTextContent("0/1명합정동망원동 들러요");
    expect(within(car).queryByRole("button")).not.toBeInTheDocument();

    fireEvent.change(screen.getByRole("searchbox", { name: "이름·동네 검색" }), { target: { value: "망원" } });
    expect(within(pool).queryByText("94 가람")).not.toBeInTheDocument();
    fireEvent.click(within(pool).getByRole("checkbox", { name: "94 라온 고르기" }));
    // Drivers' cars come first in the bar for people waiting for a 카풀.
    expect(within(screen.getByRole("group", { name: /^보낼/ })).getAllByRole("button").map((button) => button.textContent)).toEqual(["94 다솜 차 합정동 0/1", "1호차 0"]);
    fireEvent.click(target("94 다솜 차 합정동 0/1"));
    expect(await screen.findByText("1명을 94 다솜 차에 태웠어요.", {}, WAIT)).toBeInTheDocument();
    expect(within(car).getByText("94 라온")).toBeInTheDocument();
    expect(car).toHaveTextContent("1/1명");
  });

  it("takes nobody into a full vehicle, and picks everyone on a vehicle at once (DEC-166)", async () => {
    rides = [vehicle("v1", "1호차", { capacity: 2 }), vehicle("v2", "2호차", { capacity: 1, sortOrder: 1 })];
    people[0].rideId = "v1";
    people[2].rideId = "v1";
    await open();
    fireEvent.click(screen.getByRole("checkbox", { name: "94 나래 고르기" }));
    const cards = screen.getAllByRole("article");
    expect(target("1호차 2/2")).toBeDisabled();
    expect(target("2호차 0/1")).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "선택 해제" }));

    const all = within(cards[0]).getByRole("checkbox", { name: "1호차 전체 선택" });
    fireEvent.click(all);
    expect(screen.getByText("2명 골랐어요")).toBeInTheDocument();
    expect(target("2호차 0/1")).toBeDisabled();
    fireEvent.click(all);
    expect(screen.queryByText("2명 골랐어요")).not.toBeInTheDocument();
    fireEvent.click(all);
    fireEvent.click(within(screen.getByRole("region", { name: "고른 사람 옮기기" })).getByRole("button", { name: "미배정으로 빼기" }));
    expect(await screen.findByText("2명을 미배정으로 뺐어요.", {}, WAIT)).toBeInTheDocument();
    expect(people.every((p) => p.rideId === null)).toBe(true);
  });

  it("says so when another operator took the last seat first (DEC-166)", async () => {
    rides = [vehicle("v1", "1호차", { capacity: 1 })];
    await open();
    server.use(
      http.post(`${base}/ride-assignments`, () =>
        HttpResponse.json({ code: "CONFLICT", status: 409, reason: "OVER_CAPACITY" }, { status: 409, headers: { "Content-Type": "application/problem+json" } }),
      ),
    );
    fireEvent.click(screen.getByRole("checkbox", { name: "94 가람 고르기" }));
    fireEvent.click(target("1호차 0/1"));
    expect(await screen.findByText(/그사이 1호차에 자리가 부족해져 저장하지 않았어요/, {}, WAIT)).toBeInTheDocument();
  });

  it("asks once and shows the no-permission note when the board is closed to this person", async () => {
    let asked = 0;
    server.use(
      http.get(`${base}/ride-board`, () => {
        asked += 1;
        return HttpResponse.json({ code: "FORBIDDEN", status: 403 }, { status: 403, headers: { "Content-Type": "application/problem+json" } });
      }),
    );
    setLifecycle(EVENT, "ACTIVE", 2);
    eventById(EVENT)!.eventType = null;
    await login({ userId: localUsers[0].userId });
    render(
      <MemoryRouter initialEntries={[`/events/${EVENT}/rides`]}>
        <App />
      </MemoryRouter>,
    );
    expect(await screen.findByText(/차량 배정판을 볼 권한이 없어요/, {}, WAIT)).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(asked).toBe(1);
    expect(screen.getByText(/차량 배정판을 볼 권한이 없어요/)).toBeInTheDocument();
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
    rides = [vehicle("v1", "1호차", { driverNote: "기사 김" })];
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

  it("keeps a retreat's board on 갈 때 차량 with no 구간 switch and no flight choice (DEC-134)", async () => {
    rides = [vehicle("v1", "1호차")];
    await open("RETREAT");
    expect(screen.getByRole("heading", { name: "갈 때 · 차량 1대" })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "구간" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "차량 추가" }));
    const form = screen.getByRole("form", { name: "차량 추가" });
    expect(within(form).queryByRole("group", { name: "종류" })).not.toBeInTheDocument();
    expect(within(form).queryByLabelText("편명")).not.toBeInTheDocument();
    expect(boardQueries.every((query) => query === "")).toBe(true);
  });

  it("adds an outbound and a return flight on a vision trip and puts people on each (DEC-134)", async () => {
    await open("VISION_TRIP");
    expect(screen.getByRole("heading", { name: "아직 차량이 없어요" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "차량·항공편 추가" }));
    let form = screen.getByRole("form", { name: "차량·항공편 추가" });
    // A trip that flies starts the form on 항공편.
    expect(within(within(form).getByRole("group", { name: "종류" })).getByRole("button", { name: "항공편" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.change(within(form).getByLabelText("편명"), { target: { value: "KE689" } });
    fireEvent.change(within(form).getByLabelText("출발 공항"), { target: { value: "ICN" } });
    fireEvent.change(within(form).getByLabelText("출발 시각"), { target: { value: "10:30" } });
    fireEvent.change(within(form).getByLabelText("도착 공항"), { target: { value: "PNH" } });
    fireEvent.change(within(form).getByLabelText("도착 시각"), { target: { value: "13:20" } });
    fireEvent.change(within(form).getByLabelText("좌석"), { target: { value: "200" } });
    fireEvent.click(within(form).getByRole("button", { name: "추가" }));
    expect(await screen.findByText("KE689를 만들었어요.", {}, WAIT)).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "갈 때 · 항공편 1편" }, WAIT)).toBeInTheDocument();
    expect(screen.getByText("1/22 ICN 10:30 → PNH 13:20")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "항공편" })).toBeInTheDocument();
    await settled();

    // Everyone needs a flight: the 이동 수단 filter is gone and 다솜 (자차) is in the pool too.
    const pool = screen.getByRole("group", { name: "미배정 참가자" });
    expect(within(pool).getByText("94 다솜")).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "이동 수단" })).not.toBeInTheDocument();
    fireEvent.click(within(pool).getByRole("checkbox", { name: "94 가람 고르기" }));
    fireEvent.click(within(pool).getByRole("checkbox", { name: "94 다솜 고르기" }));
    fireEvent.click(target("KE689 0/200"));
    expect(await screen.findByText("2명을 KE689에 태웠어요.", {}, WAIT)).toBeInTheDocument();
    expect(others.get("p-가람|OUTBOUND:FLIGHT")).toBe("v1");
    await settled();

    fireEvent.click(screen.getByRole("button", { name: "차량·항공편 추가" }));
    form = screen.getByRole("form", { name: "차량·항공편 추가" });
    fireEvent.click(within(within(form).getByRole("group", { name: "방향" })).getByRole("button", { name: "올 때" }));
    fireEvent.change(within(form).getByLabelText("편명"), { target: { value: "KE690" } });
    fireEvent.click(within(form).getByRole("button", { name: "추가" }));
    expect(await screen.findByRole("heading", { name: "올 때 · 항공편 1편" }, WAIT)).toBeInTheDocument();
    const lanes = screen.getByRole("group", { name: "구간" });
    expect(within(lanes).getAllByRole("button").map((button) => button.textContent)).toEqual(["갈 때 항공편", "올 때 항공편"]);
    expect(rides.map((ride) => `${ride.leg} ${ride.kind} ${ride.name}`)).toEqual(["OUTBOUND FLIGHT KE689", "RETURN FLIGHT KE690"]);

    fireEvent.click(within(lanes).getByRole("button", { name: "갈 때 항공편" }));
    expect(await screen.findByRole("heading", { name: "갈 때 · 항공편 1편" }, WAIT)).toBeInTheDocument();
    expect(boardQueries).toContain("?leg=RETURN&kind=FLIGHT");
  });

  it("changes nothing on the cards when someone is picked, and floats the bar and the notice, so the list never moves (#1476)", async () => {
    rides = [vehicle("v1", "1호차")];
    await open();
    const card = screen.getByRole("article", { name: "1호차" });
    const before = card.innerHTML;
    fireEvent.click(screen.getByRole("checkbox", { name: "94 가람 고르기" }));
    expect(card.innerHTML).toBe(before);
    expect(screen.getByRole("region", { name: "고른 사람 옮기기" })).toHaveClass("event-groups__bar--float");
    fireEvent.click(target("1호차 0"));
    expect((await screen.findByText(/1호차에 태웠어요/, {}, WAIT)).closest(".event-groups__toast-dock")).not.toBeNull();
  });

  it("groups by the working copy's 조 before they are published, and unfolds a card's names on demand (DEC-168)", async () => {
    published1 = false;
    draftGroups = [{ groupId: "g9", name: "새 조", sortOrder: 0 }];
    for (const p of people) p.group = null;
    people[0].draftGroupId = "g9";
    people[1].draftGroupId = "g9";
    people[1].rideId = "v1";
    rides = [vehicle("v1", "1호차")];
    await open();
    const pool = screen.getByRole("group", { name: "미배정 참가자" });
    expect(within(pool).getByRole("region", { name: "새 조" })).toHaveTextContent("새 조1/2명남 1 여 0");
    const card = screen.getByRole("article", { name: "1호차" });
    expect(within(card).getByRole("region", { name: "새 조" })).toBeInTheDocument();
    expect(within(card).queryByText("94 나래")).not.toBeInTheDocument();
    fireEvent.click(within(card).getByRole("button", { name: "1호차 이름 보기" }));
    expect(within(card).getByText("94 나래")).toBeInTheDocument();
    fireEvent.click(within(card).getByRole("button", { name: "1호차 이름 보기" }));
    // A name search looks on the vehicles too.
    fireEvent.change(screen.getByRole("searchbox", { name: "이름 검색" }), { target: { value: "나래" } });
    expect(within(card).getByText("94 나래")).toBeInTheDocument();
    expect(screen.queryByText("94 가람")).not.toBeInTheDocument();
  });

  it("shows a move before the server answers, and puts the person back when the seats ran out meanwhile (#1467)", async () => {
    // No 조 at all: the names show on the cards without unfolding.
    published1 = false;
    rides = [vehicle("v1", "1호차"), vehicle("v2", "2호차", { capacity: 1 })];
    people[0].rideId = "v1";
    await open();
    const isIn = (ride: string, label: string) => within(screen.getByRole("article", { name: ride })).queryByRole("checkbox", { name: `${label} 고르기` }) !== null;
    const send = (label: string) => {
      fireEvent.click(screen.getByRole("checkbox", { name: `${label} 고르기` }));
      fireEvent.click(target("2호차 0/1"));
    };
    let release = () => {};
    let held = new Promise<void>((resolve) => (release = resolve));
    let refuse = true;
    server.use(
      http.post(`${base}/ride-assignments`, async () => {
        await held;
        return refuse
          ? HttpResponse.json({ code: "CONFLICT", status: 409, reason: "OVER_CAPACITY" }, { status: 409, headers: { "Content-Type": "application/problem+json" } })
          : undefined;
      }),
    );

    send("94 가람");
    await waitFor(() => expect(isIn("2호차", "94 가람")).toBe(true));
    expect(isIn("1호차", "94 가람")).toBe(false);
    release();
    expect(await screen.findByText("그사이 2호차에 자리가 부족해져 저장하지 않았어요.", { exact: false }, WAIT)).toBeInTheDocument();
    expect(isIn("1호차", "94 가람")).toBe(true);
    expect(isIn("2호차", "94 가람")).toBe(false);
    await settled();

    refuse = false;
    held = new Promise<void>((resolve) => (release = resolve));
    fireEvent.click(target("2호차 0/1"));
    await waitFor(() => expect(isIn("2호차", "94 가람")).toBe(true));
    expect(people[0].rideId).toBe("v1");
    release();
    expect(await screen.findByText(/1명을 2호차에 태웠어요/, {}, WAIT)).toBeInTheDocument();
    expect(people[0].rideId).toBe("v2");
  });
});
