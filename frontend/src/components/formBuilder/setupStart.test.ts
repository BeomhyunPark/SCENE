import { describe, expect, it } from "vitest";
import { draftsFor } from "../../ai/taskSuggestions/templates";
import type { EventFeature } from "../../api/eventFeatures";
import { recommendedFeatures } from "../../api/eventFeatures";
import { eventKind } from "../../api/eventKinds";
import { EVENT_TYPE_OPTIONS } from "../../api/eventTypes";
import { asksPickup } from "../fieldState";
import { presetWording, PRESET_WORDINGS } from "./presetWording";
import { bundlesFor } from "./questionBundles";
import { initialSetup } from "./setupStart";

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
    expect(setup.attendance).toEqual({ partial: false, worshipOnly: false, mode: "RANGE", noLodging: false });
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
  });

  it("asks 숙박 once the event turns 숙소 on, and never asks children how they travel", () => {
    const school = initialSetup(null, 3, { eventType: "BIBLE_SCHOOL", features: on("rooms", "rides") });
    expect(school.attendance.noLodging).toBe(true);
    expect(Object.values(school.transport)).toEqual(Array(6).fill(false));
    // 캠프 may run its own bus: that alone, and only while 차량 is on.
    const camp = initialSetup(null, 3, { eventType: "CAMP", features: on("rooms", "rides") });
    expect(camp.transport).toEqual({ groupBus: true, worshipShuttle: false, car: false, publicTransit: false, support: false, partialByTime: false });
    expect(Object.values(initialSetup(null, 3, { eventType: "CAMP", features: on("rooms") }).transport)).toEqual(Array(6).fill(false));
    const outreach = initialSetup(null, 1, { eventType: "OUTREACH", features: on("rides") });
    expect(outreach.transport).toMatchObject({ groupBus: true, car: true, publicTransit: true });
  });

  it("never asks how people travel on a trip that travels together", () => {
    const setup = initialSetup(null, 5, { eventType: "VISION_TRIP", features: on("rooms", "rides") });
    expect(Object.values(setup.transport)).toEqual(Array(6).fill(false));
    expect(setup.attendance.noLodging).toBe(true);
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

  it("leaves a saved setup alone", () => {
    const saved = { ...RETREAT_START, generatedFor: { startDate: "2027-07-23", endDate: "2027-07-25" } };
    expect(initialSetup(saved as never, 3, { eventType: "BIBLE_SCHOOL", features: on() })).toMatchObject(RETREAT_START);
  });
});
