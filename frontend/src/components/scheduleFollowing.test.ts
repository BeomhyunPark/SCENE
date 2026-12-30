import { describe, expect, it } from "vitest";
import { inputOf, type ScheduleItem } from "../api/schedule";
import { followingPlan, movesOf, type FollowingMove } from "./scheduleFollowing";

function item(title: string, startTime: string, endTime: string | null, more: Partial<ScheduleItem> = {}): ScheduleItem {
  return {
    itemId: title,
    day: 1,
    date: "2027-01-22",
    startTime,
    endTime,
    endsNextDay: endTime !== null && endTime < startTime,
    startsAt: null,
    endsAt: null,
    title,
    place: null,
    description: null,
    category: "PROGRAM",
    audience: "ALL",
    leadersOnly: false,
    slotId: null,
    sortOrder: 0,
    version: 1,
    updatedAt: null,
    updatedByDisplayName: null,
    publishState: "UNCHANGED",
    outOfPeriod: false,
    koreaTime: false,
    cueCount: 0,
    choiceCount: 0,
    ...more,
  };
}

const days = [{ day: 1, date: "2027-01-22", dayLabel: "" }];
function plan(items: ScheduleItem[], change: { startTime?: string; endTime?: string | null }, timeZone = "Asia/Seoul") {
  const before = inputOf(items[0]);
  return followingPlan({ items, days, timeZone }, items[0].itemId, before, { ...before, ...change });
}
const lines = (moves: FollowingMove[] | null | undefined) => moves?.map((move) => `${move.item.title} ${move.startTime}-${move.endTime ?? ""}`);

describe("followingPlan (DEC-171)", () => {
  const talk = item("특강", "11:00", "12:00");

  it("moves everything after it that day, and nothing before or beside it", () => {
    const result = plan([talk, item("아침", "08:00", "09:00"), item("점심 준비", "11:30", "12:00"), item("점심", "12:00", "13:00"), item("집회", "19:00", null), item("다음 날", "13:00", null, { day: 2 })], { endTime: "12:30" });
    expect(lines(result?.all)).toEqual(["점심 12:30-13:30", "집회 19:30-"]);
    expect(lines(plan([talk, item("점심", "12:00", "13:00")], { endTime: "11:50" })?.all)).toEqual(["점심 11:50-12:50"]);
  });

  it("lets a break take the delay, so what is after it stays", () => {
    const result = plan([talk, item("점심", "12:00", "13:00"), item("휴식", "13:00", "14:00"), item("활동", "14:00", "15:00")], { endTime: "12:30" });
    expect(lines(result?.absorb)).toEqual(["점심 12:30-13:30", "휴식 13:30-14:00"]);
    expect(result?.absorb?.[1].shortened).toEqual({ from: 60, to: 30 });
  });

  it("keeps ten minutes of a break and passes the rest on", () => {
    const result = plan([talk, item("쉬는 시간", "12:00", "12:20"), item("점심", "12:20", "13:20"), item("집회", "14:00", "15:00")], { endTime: "12:30" });
    // 10 of the 30 minutes in the break, the other 20 in the empty time after lunch.
    expect(lines(result?.absorb)).toEqual(["쉬는 시간 12:30-12:40", "점심 12:40-13:40"]);
  });

  it("offers it only when it differs from the other choices", () => {
    const tight = plan([talk, item("점심", "12:00", "13:00"), item("활동", "13:00", "14:00")], { endTime: "12:30" });
    expect(tight).toMatchObject({ absorb: null, absorbAs: "all" });
    const loose = plan([talk, item("점심", "13:00", "14:00")], { endTime: "12:30" });
    expect(loose).toMatchObject({ absorb: null, absorbAs: "none" });
    // An item without an end may last until the next one: the time after it is not free.
    expect(plan([talk, item("점심", "12:00", null), item("활동", "14:00", "15:00")], { endTime: "12:30" })?.absorb).toBeNull();
  });

  it("leaves an item that would pass midnight and never sends it", () => {
    const result = plan([talk, item("모임", "22:30", "23:50"), item("취침", "23:50", null)], { endTime: "12:30" });
    expect(result?.all.map((move) => move.pastMidnight)).toEqual([false, true]);
    expect(result?.all[0]).toMatchObject({ startTime: "23:00", endTime: "00:20" });
    expect(movesOf(result, "all", new Set()).map((move) => move.itemId)).toEqual(["모임"]);
    expect(movesOf(result, "all", new Set(["모임"]))).toEqual([]);
    expect(movesOf(result, "none", new Set())).toEqual([]);
  });

  it("orders a Korea-time item by its local hour", () => {
    // 13:30 in Seoul is 11:30 in Phnom Penh: beside the talk, not after it.
    const result = plan([talk, item("영상 인사", "13:30", null, { koreaTime: true }), item("점심", "12:00", "13:00")], { endTime: "12:30" }, "Asia/Phnom_Penh");
    expect(lines(result?.all)).toEqual(["점심 12:30-13:30"]);
  });

  it("has nothing to offer without a time change or on another day", () => {
    const items = [talk, item("점심", "12:00", "13:00")];
    expect(plan(items, {})).toBeNull();
    const before = inputOf(talk);
    expect(followingPlan({ items, days, timeZone: "Asia/Seoul" }, "특강", before, { ...before, day: 2, endTime: "12:30" })).toBeNull();
  });
});
