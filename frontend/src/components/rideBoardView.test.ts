import { describe, expect, it } from "vitest";
import type { RideBoard, RideParticipant } from "../api/rides";
import { ANY, EMPTY_RIDE_FILTERS, NO_TRANSPORT, applyRideMove, applyRideResult, arrivalDays, departureLabel, flightLine, matchesRideFilters, rideName, transportOptions, unassignedLines } from "./rideBoardView";

const person = (name: string, patch: Partial<RideParticipant> = {}): RideParticipant => ({
  participantId: name,
  applicationId: null,
  name,
  cohort: "94",
  transport: { optionId: "opt_group", label: "단체 이동 차량" },
  wantsRide: true,
  group: null,
  draftGroupId: null,
  rideId: null,
  publishedRideId: null,
  ...patch,
});

const BUS = person("가");
const CAR = person("나", { transport: { optionId: "opt_car", label: "자차" }, wantsRide: false });
const NONE = person("다", { transport: null, wantsRide: false });
const RIDING = person("라", { rideId: "v1", group: { groupId: "g1", name: "1조" } });

describe("ride board filters (DEC-118 §4)", () => {
  it("starts with unassigned people who need a ride", () => {
    expect([BUS, CAR, NONE, RIDING].filter((p) => matchesRideFilters(p, EMPTY_RIDE_FILTERS)).map((p) => p.name)).toEqual(["가"]);
  });

  it("filters by transport option, no answer, group and name", () => {
    const all = { ...EMPTY_RIDE_FILTERS, assignment: "all" as const, transport: ANY };
    expect([BUS, CAR, NONE, RIDING].filter((p) => matchesRideFilters(p, { ...all, transport: "opt_car" })).map((p) => p.name)).toEqual(["나"]);
    expect([BUS, CAR, NONE, RIDING].filter((p) => matchesRideFilters(p, { ...all, transport: NO_TRANSPORT })).map((p) => p.name)).toEqual(["다"]);
    expect([BUS, CAR, NONE, RIDING].filter((p) => matchesRideFilters(p, { ...all, group: "g1" })).map((p) => p.name)).toEqual(["라"]);
    expect([BUS, CAR, NONE, RIDING].filter((p) => matchesRideFilters(p, { ...all, q: "94 나" })).map((p) => p.name)).toEqual(["나"]);
  });

  it("counts transport options for the select", () => {
    const board = { participants: [BUS, CAR, NONE, RIDING] } as RideBoard;
    expect(transportOptions(board).map((o) => o.label)).toEqual(["차량 필요 (2)", "전체", "단체 이동 차량 (2)", "자차 (1)", "답 없음 (1)"]);
  });
});

describe("a move shown before the server answers (#1467)", () => {
  const ride = (rideId: string, memberCount: number, capacity: number | null = null) => ({ rideId, name: rideId, memberCount, capacity, warnings: [] });
  const board = (kind: "VEHICLE" | "FLIGHT") =>
    ({
      boardVersion: 5,
      lane: { leg: "OUTBOUND", kind },
      lanes: [
        { leg: "OUTBOUND", kind, rideCount: 3, eligibleCount: 2, assignedCount: 1, unassignedCount: 1 },
        { leg: "RETURN", kind, rideCount: 1, eligibleCount: 2, assignedCount: 0, unassignedCount: 2 },
      ],
      rides: [ride("v1", 1), ride("v2", 0, 2), ride("v3", 0)],
      participants: [BUS, CAR, RIDING],
      publication: { hasUnpublishedChanges: false },
    }) as unknown as RideBoard;
  const changes = [
    { participantId: "가", fromRideId: null, toRideId: "v2" },
    { participantId: "나", fromRideId: null, toRideId: "v2" },
    { participantId: "라", fromRideId: "v1", toRideId: null },
  ];

  it("moves people, 인원 and the lane's counts, and leaves the rest as it is", () => {
    const before = board("VEHICLE");
    const next = applyRideMove(before, changes);
    expect(next.participants.map((p) => p.rideId)).toEqual(["v2", "v2", null]);
    expect(next.rides.map((r) => r.memberCount)).toEqual([0, 2, 0]);
    expect(next.rides[2]).toBe(before.rides[2]);
    // 나 drives, so a vehicle for 나 takes nobody off 미배정.
    expect(next.lanes[0]).toMatchObject({ assignedCount: 2, unassignedCount: 1 });
    expect(next.lanes[1]).toBe(before.lanes[1]);
    expect(next.publication.hasUnpublishedChanges).toBe(true);
    // Everyone needs a flight.
    expect(applyRideMove(board("FLIGHT"), changes).lanes[0]).toMatchObject({ assignedCount: 2, unassignedCount: 0 });
  });

  it("takes the new version only when nobody else wrote in between", () => {
    const answer = { changed: 1, alreadyApplied: 0, rides: [{ rideId: "v2", memberCount: 2, warnings: [] }] };
    expect(applyRideResult(board("VEHICLE"), { ...answer, boardVersion: 6 })).toMatchObject({ boardVersion: 6, rides: [{}, { memberCount: 2 }, {}] });
    expect(applyRideResult(board("VEHICLE"), { ...answer, boardVersion: 7 }).boardVersion).toBe(5);
  });
});

describe("ride labels", () => {
  it("names a vehicle, a deleted one and 미배정", () => {
    const rides = [{ rideId: "v1", name: "1호차" }] as RideBoard["rides"];
    expect(rideName(rides, "v1")).toBe("1호차");
    expect(rideName(rides, "v9")).toBe("지워진 차량");
    expect(rideName(rides, null)).toBe("미배정");
  });

  it("writes the departure with the event date when there is one", () => {
    const days = [{ day: 1, date: "2027-01-22" }];
    expect(departureLabel({ departureDay: 1, departureTime: "07:30" }, days)).toBe("1/22 07:30 출발");
    expect(departureLabel({ departureDay: 2, departureTime: null }, [])).toBe("2일차 출발");
    expect(departureLabel({ departureDay: null, departureTime: null }, days)).toBeNull();
  });
});

describe("flight arrival day (차량-기타 12-17)", () => {
  const days = [
    { day: 1, date: "2027-02-25" },
    { day: 2, date: "2027-02-26" },
    { day: 3, date: "2027-02-27" },
  ];

  it("adds the day after the event for a night flight home, across a month end", () => {
    expect(arrivalDays(days).at(-1)).toEqual({ day: 4, date: "2027-02-28" });
    expect(arrivalDays([{ day: 1, date: "2027-02-28" }]).at(-1)).toEqual({ day: 2, date: "2027-03-01" });
    expect(arrivalDays([])).toEqual([]);
  });

  it("writes that day's date on the board line", () => {
    const ride = { meetingPoint: "PNH", departureDay: 3, departureTime: "23:40", arrivalPoint: "ICN", arrivalDay: 4, arrivalTime: "07:00" };
    expect(flightLine(ride, days)).toBe("2/27 PNH 23:40 → ICN 07:00 (2/28)");
  });
});

describe("unassignedLines", () => {
  it("one lane keeps the single total", () => {
    expect(unassignedLines([{ leg: "OUTBOUND", kind: "VEHICLE", unassignedCount: 3 }], 3)).toEqual(["미배정 3명"]);
    expect(unassignedLines([], 0)).toEqual(["미배정 0명"]);
  });

  it("several lanes name each lane instead of a sum larger than the people", () => {
    const lanes = [
      { leg: "OUTBOUND", kind: "VEHICLE", unassignedCount: 4 },
      { leg: "OUTBOUND", kind: "FLIGHT", unassignedCount: 1 },
      { leg: "RETURN", kind: "FLIGHT", unassignedCount: 3 },
      { leg: "RETURN", kind: "VEHICLE", unassignedCount: 0 },
    ] as const;
    expect(unassignedLines([...lanes], 8)).toEqual(["갈 때 차량 미배정 4명", "갈 때 항공편 미배정 1명", "올 때 항공편 미배정 3명"]);
    expect(unassignedLines([lanes[3], { ...lanes[3], leg: "OUTBOUND" }], 0)).toEqual(["미배정 0명"]);
  });
});
