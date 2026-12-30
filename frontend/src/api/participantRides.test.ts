import { describe, expect, it } from "vitest";
import { departureText, parseParticipantRides } from "./participantRides";

describe("participant rides (DEC-118 §8)", () => {
  it("keeps only the card's keys", () => {
    const parsed = parseParticipantRides({
      status: "ASSIGNED",
      publishedAt: "2027-01-20T09:00:00Z",
      myRide: { name: "1호차", meetingPoint: "교회 앞", departureDay: 1, departureDate: "2027-01-22", departureTime: "07:30", driverNote: "비밀", riders: ["x"] },
    });
    expect(parsed.myRide).toEqual({
      leg: "OUTBOUND",
      kind: "VEHICLE",
      name: "1호차",
      meetingPoint: "교회 앞",
      departureDate: "2027-01-22",
      departureTime: "07:30",
      arrivalPoint: null,
      arrivalDate: null,
      arrivalTime: null,
      headcount: null,
    });
    expect(parsed.myRides).toHaveLength(1);
  });

  it("reads the 인원 확인 numbers of someone who counts (DEC-176)", () => {
    const ride = (headcount: unknown) => parseParticipantRides({ status: "ASSIGNED", myRide: { name: "1호차", headcount } }).myRide?.headcount;
    expect(ride({ rideId: "r1", present: 38, total: 40, names: ["x"] })).toEqual({ rideId: "r1", present: 38, total: 40 });
    expect(ride({ present: 38, total: 40 })).toBeNull();
  });

  it("reads every lane's ride with a flight's arrival (DEC-134)", () => {
    const flight = { leg: "OUTBOUND", kind: "FLIGHT", name: "KE689", meetingPoint: "ICN", departureDate: "2027-03-02", departureTime: "10:30", arrivalPoint: "PNH", arrivalDate: "2027-03-02", arrivalTime: "13:20" };
    const parsed = parseParticipantRides({
      status: "ASSIGNED",
      myRide: { name: "1호차", kind: "VEHICLE", arrivalPoint: "무시" },
      myRides: [{ name: "1호차", kind: "VEHICLE", arrivalPoint: "무시" }, flight, { ...flight, leg: "RETURN", name: "KE690" }],
    });
    expect(parsed.myRides.map((ride) => `${ride.leg} ${ride.kind} ${ride.name}`)).toEqual(["OUTBOUND VEHICLE 1호차", "OUTBOUND FLIGHT KE689", "RETURN FLIGHT KE690"]);
    expect(parsed.myRides[0].arrivalPoint).toBeNull();
    expect(parsed.myRides[1]).toMatchObject({ meetingPoint: "ICN", arrivalPoint: "PNH", arrivalTime: "13:20" });
  });

  it("reads an unknown status as not published and a missing ride as unassigned", () => {
    expect(parseParticipantRides({ status: "LATER" }).status).toBe("NOT_PUBLISHED");
    expect(parseParticipantRides({ status: "ASSIGNED", myRide: null }).status).toBe("UNASSIGNED");
  });

  it("writes the departure like the notification", () => {
    expect(departureText({ departureDate: "2027-01-22", departureTime: "07:30" })).toBe("1월 22일 (금) 07:30");
    expect(departureText({ departureDate: null, departureTime: "07:30" })).toBe("07:30");
    expect(departureText({ departureDate: null, departureTime: null })).toBeNull();
  });
});
