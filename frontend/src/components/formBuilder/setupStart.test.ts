import { describe, expect, it } from "vitest";
import { draftsFor } from "../../ai/taskSuggestions/templates";
import type { EventFeature } from "../../api/eventFeatures";
import { recommendedFeatures } from "../../api/eventFeatures";
import { eventKind } from "../../api/eventKinds";
import type { EventType } from "../../api/events";
import { EVENT_TYPE_OPTIONS } from "../../api/eventTypes";
import { asksPickup } from "../fieldState";
import { presetWording, PRESET_WORDINGS } from "./presetWording";
import { bundlesFor } from "./questionBundles";
import { asksAttendance, asksDayTable, initialSetup, kindMode, overflow, partialMode, slotCount } from "./setupStart";

const on = (...features: EventFeature[]) => new Set<EventFeature>(features);

/** The setup a 3-day 수련회 started with before #1297, written out so a change to it fails here. */
const RETREAT_START = {
  gender: true,
  middleGroup: false,
  cell: false,
  middleGroups: [],
  cells: [],
  attendance: { partial: true, worshipOnly: false, mode: "RANGE", noLodging: true },
  schedule: [
    { breakfast: false, lunch: false, dinner: true, worship: true },
    { breakfast: true, lunch: true, dinner: true, worship: true },
    { breakfast: true, lunch: true, dinner: false, worship: false },
  ],
  transport: { groupBus: true, worshipShuttle: false, car: true, publicTransit: true, support: false, partialByTime: true },
};

describe("event kinds (#1297)", () => {
  it("has a kind for every event type on the create screen", () => {
    for (const { value } of EVENT_TYPE_OPTIONS) expect(eventKind(value).form).toBeDefined();
  });

  it("keeps 수련회 and an event without a type exactly as they were, whatever features are on", () => {
    for (const eventType of ["RETREAT", null] as const) {
      for (const features of [on(), on("rooms", "rides"), on("groups", "meals", "checkin")]) {
        expect(initialSetup(null, 3, { eventType, features })).toEqual(RETREAT_START);
      }
      expect(presetWording(eventType)).toBe(PRESET_WORDINGS.RETREAT);
      expect(asksPickup(eventType)).toBe(false);
    }
    expect(recommendedFeatures("RETREAT")).toEqual(["groups", "rooms", "meals", "checkin", "fees"]);
    expect(recommendedFeatures(null)).toEqual([]);
    expect(draftsFor("RETREAT", "TWO_TO_THREE_DAYS").map((task) => task.title)).toContain("숙소 확정");
    expect(draftsFor("RETREAT", "TWO_TO_THREE_DAYS").find((task) => task.title === "장소 확정")?.daysBefore).toBe(180);
    expect(draftsFor(null, "TWO_TO_THREE_DAYS").find((task) => task.title === "장소 확정")?.daysBefore).toBe(180);
  });

  it("starts 성경학교 as a daytime event for children", () => {
    const setup = initialSetup(null, 3, { eventType: "BIBLE_SCHOOL", features: on("groups", "meals", "checkin") });
    // #1328: a partial attendee of 성경학교 chooses only the days they come.
    expect(setup.attendance).toEqual({ partial: false, worshipOnly: false, mode: "DAYS", noLodging: false });
    // #1320: 예배 in the morning and 점심, no 아침·저녁; 소속 is called 반.
    expect(setup.columns?.map((column) => column.key)).toEqual(["worship", "lunch"]);
    expect(setup.schedule).toEqual(Array(3).fill({ worship: true, lunch: true }));
    expect(setup.middleGroupWord).toBe("반");
    expect(Object.values(setup.transport)).toEqual(Array(6).fill(false));
    expect(bundlesFor("BIBLE_SCHOOL").fitting.map((bundle) => bundle.key)).toEqual(["GUARDIAN", "CHILD"]);
    expect(asksPickup("BIBLE_SCHOOL")).toBe(true);
    const tasks = draftsFor("BIBLE_SCHOOL", "TWO_TO_THREE_DAYS");
    expect(tasks.map((task) => task.title)).not.toContain("숙소 확정");
    expect(tasks.find((task) => task.title === "장소 확정")?.daysBefore).toBe(60);
    // #1343: 조·조장 in the event's words on screen, and no 숙소 where nobody sleeps.
    expect(tasks.map((task) => task.title)).toEqual(expect.arrayContaining(["조장 모집", "조 편성"]));
    expect(tasks.flatMap((task) => task.checklist)).toContain("식사 쪽에 인원 알리기");
    expect(tasks.flatMap((task) => [task.title, ...task.checklist]).join()).not.toMatch(/모둠|인도자|숙소/);
    expect(draftsFor("RETREAT", "TWO_TO_THREE_DAYS").flatMap((task) => task.checklist)).toContain("식사·숙소 쪽에 인원 알리기");
    expect(draftsFor("CAMP", "ONE_DAY").flatMap((task) => task.checklist)).toContain("식사 쪽에 인원 알리기");
  });

  it("asks 숙박 once the event turns 숙소 on, and never asks children how they travel", () => {
    const school = initialSetup(null, 3, { eventType: "BIBLE_SCHOOL", features: on("rooms", "rides") });
    expect(school.attendance.noLodging).toBe(true);
    expect(Object.values(school.transport)).toEqual(Array(6).fill(false));
    // 캠프 may run its own bus: that alone, and only while 차량 is on.
    const camp = initialSetup(null, 3, { eventType: "CAMP", features: on("rooms", "rides") });
    expect(camp.transport).toEqual({ groupBus: true, worshipShuttle: false, car: false, publicTransit: false, support: false, partialByTime: true });
    expect(Object.values(initialSetup(null, 3, { eventType: "CAMP", features: on("rooms") }).transport)).toEqual(Array(6).fill(false));
    const outreach = initialSetup(null, 1, { eventType: "OUTREACH", features: on("rides") });
    expect(outreach.transport).toMatchObject({ groupBus: true, car: true, publicTransit: true });
  });

  it("never asks how people travel on a trip that travels together", () => {
    const setup = initialSetup(null, 5, { eventType: "VISION_TRIP", features: on("rooms", "rides") });
    expect(Object.values(setup.transport)).toEqual(Array(6).fill(false));
    // Everyone sleeps where the trip does (#1384).
    expect(setup.attendance.noLodging).toBe(false);
    expect(setup.schedule[0]).toEqual({ breakfast: true, lunch: true, dinner: true, worship: false });
  });

  it("asks 구분 on children's events only, so 교사 apply without the 보호자 questions (#1303)", () => {
    for (const eventType of ["BIBLE_SCHOOL", "CAMP"] as const) {
      expect(initialSetup(null, 3, { eventType, features: on() }).roles).toBe(true);
    }
    for (const eventType of ["RETREAT", "VISION_TRIP", "OUTREACH", "WORKSHOP", "OTHER", null] as const) {
      expect(initialSetup(null, 3, { eventType, features: on() })).not.toHaveProperty("roles");
    }
  });

  it("takes partial attendance by kind: a range, days, or not at all (#1328)", () => {
    const start = (eventType: EventType | null) => initialSetup(null, 3, { eventType, features: on() }).attendance;
    expect(start("RETREAT")).toMatchObject({ partial: true, worshipOnly: false, mode: "RANGE" });
    expect(start("CAMP")).toMatchObject({ partial: true, mode: "RANGE" });
    expect(start(null)).toMatchObject({ partial: true, mode: "RANGE" });
    expect(start("WORKSHOP")).toMatchObject({ partial: true, mode: "DAYS" });
    expect(start("OTHER")).toMatchObject({ partial: false, mode: "DAYS" });
    for (const trip of ["VISION_TRIP", "SHORT_TERM_MISSION", "OUTREACH"] as const) {
      expect(start(trip).partial).toBe(false);
      expect(asksAttendance({ eventType: trip, features: on() }, initialSetup(null, 3, { eventType: trip, features: on() }))).toBe(false);
    }
    // A trip saved with partial attendance on still shows it, so it can be turned off.
    const saved = initialSetup(null, 3, { eventType: "RETREAT", features: on() });
    expect(asksAttendance({ eventType: "OUTREACH", features: on() }, saved)).toBe(true);
    expect(kindMode({ eventType: "BIBLE_SCHOOL", features: on() })).toBe("DAYS");
    expect(kindMode({ eventType: "VISION_TRIP", features: on() })).toBe("RANGE");
  });

  it("asks the day table only with partial attendance or 식수 (#1328)", () => {
    const trip = initialSetup(null, 5, { eventType: "VISION_TRIP", features: on() });
    expect(asksDayTable({ eventType: "VISION_TRIP", features: on() }, trip)).toBe(false);
    expect(asksDayTable({ eventType: "VISION_TRIP", features: on("meals") }, trip)).toBe(true);
    const worship = { ...trip, attendance: { ...trip.attendance, worshipOnly: true } };
    expect(asksDayTable({ eventType: "VISION_TRIP", features: on() }, worship)).toBe(true);
    const retreat = initialSetup(null, 3, { eventType: "RETREAT", features: on() });
    expect(asksDayTable({ eventType: "RETREAT", features: on() }, retreat)).toBe(true);
    // Hiding the table keeps its values.
    expect(trip.schedule).toHaveLength(5);
  });

  it("leaves a saved setup alone", () => {
    const saved = { ...RETREAT_START, generatedFor: { startDate: "2027-07-23", endDate: "2027-07-25" } };
    expect(initialSetup(saved as never, 3, { eventType: "BIBLE_SCHOOL", features: on() })).toMatchObject(RETREAT_START);
  });
});

describe("long events (#1336)", () => {
  const retreat = { eventType: "RETREAT" as EventType, features: on() };

  it("starts a 14-day 수련회 asking partial attendees their days, since its slots pass 50", () => {
    const setup = initialSetup(null, 14, retreat);
    expect(setup.schedule).toHaveLength(14);
    expect(slotCount(setup)).toBeGreaterThan(50);
    expect(setup.attendance).toMatchObject({ partial: true, mode: "DAYS", worshipOnly: false });
    expect(overflow(setup)).toBeNull();
  });

  it("keeps arrival and departure while the slots fit, as an 11-day 수련회 does", () => {
    const setup = initialSetup(null, 11, retreat);
    expect(slotCount(setup)).toBeLessThanOrEqual(50);
    expect(setup.attendance.mode).toBe("RANGE");
    expect(partialMode(retreat, setup)).toBe("RANGE");
  });

  it("says what does not fit: slots asked one by one, or more than 50 days", () => {
    const long = initialSetup(null, 14, retreat);
    expect(overflow({ ...long, attendance: { ...long.attendance, mode: "RANGE" } })).toBe("slots");
    expect(overflow({ ...long, attendance: { ...long.attendance, partial: false } })).toBeNull();
    const longer = initialSetup(null, 60, retreat);
    expect(longer.attendance.partial).toBe(false);
    expect(overflow(longer)).toBeNull();
    expect(overflow({ ...longer, attendance: { ...longer.attendance, partial: true, mode: "DAYS" } })).toBe("days");
  });
});
