import { describe, expect, it } from "vitest";
import { departureText, parseParticipantRides } from "./participantRides";

describe("participant rides (DEC-113 §8)", () => {
  it("keeps only the card's keys", () => {
    const parsed = parseParticipantRides({
      status: "ASSIGNED",
      publishedAt: "2027-01-20T09:00:00Z",
      myRide: { name: "1호차", meetingPoint: "교회 앞", departureDay: 1, departureDate: "2027-01-22", departureTime: "07:30", driverNote: "비밀", riders: ["x"] },
    });
    expect(parsed.myRide).toEqual({ name: "1호차", meetingPoint: "교회 앞", departureDate: "2027-01-22", departureTime: "07:30" });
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
