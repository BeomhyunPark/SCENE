import { describe, expect, it } from "vitest";
import {
  eventTimeZone,
  isLocalTime,
  offsetMinutes,
  startOfDayMs,
  timeZoneLabel,
  timeZoneOptions,
  utcOffsetLabel,
  wallTimeToIso,
} from "./eventTimeZone";

const WINTER = Date.parse("2027-01-15T00:00:00Z");
const SUMMER = Date.parse("2027-07-15T00:00:00Z");

describe("event time zone (DEC-131)", () => {
  it("is Seoul unless the event says otherwise", () => {
    expect(eventTimeZone(undefined)).toBe("Asia/Seoul");
    expect(eventTimeZone({})).toBe("Asia/Seoul");
    expect(eventTimeZone({ timeZone: "Asia/Phnom_Penh" })).toBe("Asia/Phnom_Penh");
    expect(isLocalTime("Asia/Seoul")).toBe(false);
    expect(isLocalTime(undefined)).toBe(false);
    expect(isLocalTime("Asia/Tokyo")).toBe(true);
  });

  it("labels zones in Korean with a short UTC offset", () => {
    expect(timeZoneLabel("Asia/Seoul", WINTER)).toBe("한국 (서울) · UTC+9");
    expect(timeZoneLabel("Asia/Phnom_Penh", WINTER)).toBe("캄보디아 · UTC+7");
    expect(utcOffsetLabel("Asia/Kolkata", WINTER)).toBe("UTC+5:30");
    expect(utcOffsetLabel("Asia/Kathmandu", WINTER)).toBe("UTC+5:45");
    expect(utcOffsetLabel("America/Los_Angeles", WINTER)).toBe("UTC−8");
    expect(utcOffsetLabel("America/Los_Angeles", SUMMER)).toBe("UTC−7");
    expect(utcOffsetLabel("Australia/Sydney", WINTER)).toBe("UTC+11");
  });

  it("starts the list with Seoul and keeps a stored zone outside it", () => {
    const options = timeZoneOptions("Asia/Seoul", WINTER);
    expect(options[0]).toEqual({ value: "Asia/Seoul", label: "한국 (서울) · UTC+9" });
    expect(options.some((option) => option.value === "Asia/Phnom_Penh")).toBe(true);
    const odd = timeZoneOptions("Europe/Paris", WINTER);
    expect(odd.at(-1)).toEqual({ value: "Europe/Paris", label: "Europe/Paris · UTC+1" });
  });

  it("turns a wall-clock time into an instant with that zone's offset", () => {
    expect(offsetMinutes("Asia/Seoul", WINTER)).toBe(540);
    expect(wallTimeToIso("2027-03-10T09:00", "Asia/Phnom_Penh")).toBe("2027-03-10T09:00:00+07:00");
    expect(wallTimeToIso("2027-03-14T12:00", "America/New_York")).toBe("2027-03-14T12:00:00-04:00");
    expect(wallTimeToIso("not", "Asia/Seoul")).toBeNull();
    expect(startOfDayMs("2027-03-10", "Asia/Phnom_Penh")).toBe(Date.parse("2027-03-09T17:00:00Z"));
  });
});
