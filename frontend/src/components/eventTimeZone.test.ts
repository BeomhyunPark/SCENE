import { describe, expect, it } from "vitest";
import {
  eventTimeZone,
  isLocalTime,
  koreaGapLabel,
  offsetMinutes,
  startOfDayMs,
  timeZoneLabel,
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
    expect(timeZoneLabel("Asia/Seoul", WINTER)).toBe("한국 · UTC+9");
    expect(timeZoneLabel("Asia/Phnom_Penh", WINTER)).toBe("캄보디아 · UTC+7");
    expect(utcOffsetLabel("Asia/Kolkata", WINTER)).toBe("UTC+5:30");
    expect(utcOffsetLabel("Asia/Kathmandu", WINTER)).toBe("UTC+5:45");
    expect(utcOffsetLabel("America/Los_Angeles", WINTER)).toBe("UTC−8");
    expect(utcOffsetLabel("America/Los_Angeles", SUMMER)).toBe("UTC−7");
    expect(utcOffsetLabel("Australia/Sydney", WINTER)).toBe("UTC+11");
  });

  it("names any country's zone and says how far it is from Korea", () => {
    expect(timeZoneLabel("America/Chicago", WINTER)).toBe("미국 중부·시카고 · UTC−6");
    expect(timeZoneLabel("Africa/Addis_Ababa", WINTER)).toBe("에티오피아 · UTC+3");
    expect(koreaGapLabel("Asia/Seoul", WINTER)).toBe("한국과 같음");
    expect(koreaGapLabel("Asia/Phnom_Penh", WINTER)).toBe("2시간 느림");
    expect(koreaGapLabel("Asia/Kolkata", WINTER)).toBe("3시간 30분 느림");
    expect(koreaGapLabel("Pacific/Auckland", WINTER)).toBe("4시간 빠름");
    expect(koreaGapLabel("America/New_York", SUMMER)).toBe("13시간 느림");
    expect(koreaGapLabel("Mars/Base", WINTER)).toBe("");
  });

  it("turns a wall-clock time into an instant with that zone's offset", () => {
    expect(offsetMinutes("Asia/Seoul", WINTER)).toBe(540);
    expect(wallTimeToIso("2027-03-10T09:00", "Asia/Phnom_Penh")).toBe("2027-03-10T09:00:00+07:00");
    expect(wallTimeToIso("2027-03-14T12:00", "America/New_York")).toBe("2027-03-14T12:00:00-04:00");
    expect(wallTimeToIso("not", "Asia/Seoul")).toBeNull();
    expect(startOfDayMs("2027-03-10", "Asia/Phnom_Penh")).toBe(Date.parse("2027-03-09T17:00:00Z"));
  });
});
