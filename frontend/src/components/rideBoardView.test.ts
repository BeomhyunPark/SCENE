import { describe, expect, it } from "vitest";
import type { RideBoard, RideParticipant } from "../api/rides";
import { ANY, EMPTY_RIDE_FILTERS, NO_TRANSPORT, departureLabel, matchesRideFilters, rideName, transportOptions } from "./rideBoardView";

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

describe("ride board filters (DEC-113 §4)", () => {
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
