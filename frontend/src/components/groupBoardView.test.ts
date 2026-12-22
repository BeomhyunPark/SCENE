import { describe, expect, it } from "vitest";
import type { AttendanceSlot, BoardParticipant } from "../api/groups";
import {
  EMPTY_FILTERS,
  NO_ANSWER,
  cohortAverage,
  cohortSummary,
  askedFilters,
  filterOptions,
  matchesFilters,
  isDefaultGroupName,
  nextGroupName,
  renumberGroups,
  slotDays,
  slotHeadcount,
  slotRuns,
  slotRunsText,
} from "./groupBoardView";

function person(patch: Partial<BoardParticipant>): BoardParticipant {
  return {
    participantId: crypto.randomUUID(),
    applicationId: null,
    name: "김하늘",
    cohort: null,
    gender: null,
    attendance: "FULL",
    middleGroup: null,
    cell: null,
    newcomer: null,
    groupId: null,
    leader: false,
    deputy: false,
    position: null,
    publishedGroupId: null,
    publishedLeader: false,
    publishedDeputy: false,
    slotIds: null,
    staff: false,
    ...patch,
  };
}

describe("group board view", () => {
  it("orders 또래 by birth year: 98, 99, 00, 01, and the same in a card's distribution", () => {
    const people = [person({ cohort: "01" }), person({ cohort: "99" }), person({ cohort: "00" }), person({ cohort: "98" })];
    expect(filterOptions(people).cohort.map((option) => option.label)).toEqual(["98", "99", "00", "01"]);
    expect(cohortSummary(people)).toBe("98 1 · 99 1 · 00 1 · 01 1");
  });

  it("averages 또래 as years, across the century, written like the 또래 label", () => {
    const now = new Date("2027-01-22");
    const cohorts = (...values: (string | null)[]) => values.map((cohort) => person({ cohort }));
    // 97 and 01 are 1997 and 2001: 1999, not 49.
    expect(cohortAverage(cohorts("97", "01"), now)).toBe("99.0");
    expect(cohortAverage(cohorts("99", "00", "01", "01", "02"), now)).toBe("00.6");
    expect(cohortAverage(cohorts("94", "95", "95"), now)).toBe("94.7");
    expect(cohortAverage(cohorts("05"), now)).toBe("05.0");
    // Not a year, or no answer: left out; nobody with a year gives null.
    expect(cohortAverage(cohorts("97", "신입", null, "01"), now)).toBe("99.0");
    expect(cohortAverage(cohorts("신입", null), now)).toBeNull();
    expect(cohortAverage([], now)).toBeNull();
  });

  it("orders 또래 by number and puts 응답 없음 last", () => {
    const people = [person({ cohort: "100" }), person({ cohort: "94" }), person({}), person({ cohort: "94" })];
    expect(filterOptions(people).cohort.map((option) => `${option.label}:${option.count}`)).toEqual([
      "94:2",
      "100:1",
      "응답 없음:1",
    ]);
    expect(cohortSummary(people)).toBe("94 2 · 100 1 · 응답 없음 1");
  });

  it("matches 응답 없음 to missing answers only, and the assignment filter to groupId", () => {
    const missing = person({});
    const answered = person({ cell: "다윗셀", groupId: "g1" });
    const filters = { ...EMPTY_FILTERS, cell: NO_ANSWER, assignment: "all" as const };
    expect(matchesFilters(missing, filters)).toBe(true);
    expect(matchesFilters(answered, filters)).toBe(false);
    expect(matchesFilters(answered, { ...EMPTY_FILTERS })).toBe(false);
    expect(matchesFilters(answered, { ...EMPTY_FILTERS, assignment: "assigned", q: "94 김" })).toBe(false);
    expect(matchesFilters(person({ cohort: "94", groupId: "g" }), { ...EMPTY_FILTERS, assignment: "assigned", q: "94 김" })).toBe(true);
  });

  it("numbers default names by board position and keeps the operator's own names (#1098)", () => {
    const board = (...names: string[]) => names.map((name, i) => ({ groupId: `g${i}`, name, sortOrder: i, version: 0 }));
    const names = (groups: { name: string }[]) => groups.map((group) => group.name);
    expect(nextGroupName([])).toBe("1조");
    expect(nextGroupName(board("1조", "찬양팀", "3조"))).toBe("4조");
    // 3조 deleted: 4조 and 5조 move up.
    expect(names(renumberGroups(board("1조", "2조", "4조", "5조")))).toEqual(["1조", "2조", "3조", "4조"]);
    // 2조 and 3조 swapped: the names stay in place.
    expect(names(renumberGroups(board("1조", "3조", "2조", "4조")))).toEqual(["1조", "2조", "3조", "4조"]);
    expect(names(renumberGroups(board("1조", "찬양팀", "2조", "01조")))).toEqual(["1조", "찬양팀", "3조", "01조"]);
    expect(renumberGroups(board("1조", "3조")).map((group) => group.version)).toEqual([0, 1]);
    expect(["1조", "12조"].every(isDefaultGroupName)).toBe(true);
    expect(["찬양팀", "청년1팀", "01조", "0조", "1 조"].some(isDefaultGroupName)).toBe(false);
  });

  it("numbers in the event's word, and renames the old default names when it changes (#1302)", () => {
    const board = (...names: string[]) => names.map((name, i) => ({ groupId: `g${i}`, name, sortOrder: i, version: 0 }));
    const names = (groups: { name: string }[]) => groups.map((group) => group.name);
    expect(nextGroupName(board("1반", "2반"), "반")).toBe("3반");
    expect(names(renumberGroups(board("1반", "3반", "찬양조"), "반"))).toEqual(["1반", "2반", "찬양조"]);
    expect(names(renumberGroups(board("1조", "2조", "찬양팀"), "팀", "조"))).toEqual(["1팀", "2팀", "찬양팀"]);
  });
});

describe("attendance slots (#318)", () => {
  const meals = [
    [1, "DINNER", "저녁"],
    [1, "WORSHIP", "집회"],
    [2, "BREAKFAST", "아침"],
    [2, "LUNCH", "점심"],
    [2, "DINNER", "저녁"],
    [2, "WORSHIP", "집회"],
  ] as const;
  const slots: AttendanceSlot[] = meals.map(([day, meal, label], sortOrder) => ({
    slotId: `opt_d${day}_${meal.toLowerCase()}`,
    day,
    date: `2027-01-${21 + day}`,
    dayLabel: day === 1 ? "1월 22일 (금)" : "1월 23일 (토)",
    meal,
    label,
    sortOrder,
  }));
  const ids = (...indexes: number[]) => indexes.map((index) => slots[index].slotId);

  it("draws continuous runs of attended slots and says them in words", () => {
    expect(slotRuns(slots, ids(0, 1, 2, 3, 4, 5))).toEqual([{ start: 0, end: 5 }]);
    expect(slotRuns(slots, ids(1, 2, 5))).toEqual([{ start: 1, end: 2 }, { start: 5, end: 5 }]);
    expect(slotRuns(slots, [])).toEqual([]);
    expect(slotRunsText(slots, ids(0, 1, 2, 3, 4, 5))).toBe("모든 칸 참석");
    expect(slotRunsText(slots, ids(1, 2, 5))).toBe("참석 1월 22일 (금) 집회–1월 23일 (토) 아침, 1월 23일 (토) 집회");
    expect(slotRunsText(slots, [])).toBe("참석 칸 없음");
  });

  it("groups the header by day with a short date", () => {
    expect(slotDays(slots).map((day) => `${day.short}×${day.count}`)).toEqual(["1/22×2", "1/23×4"]);
  });

  it("counts people per slot, keeps 모름 (null) apart from no slot ([]), and adds up to the summary", () => {
    const groupA = [person({ slotIds: ids(0, 1, 2, 3, 4, 5) }), person({ attendance: "PARTIAL", slotIds: ids(1, 2) })];
    const groupB = [person({ attendance: "WORSHIP_ONLY", slotIds: ids(1, 5) }), person({ attendance: "PARTIAL", slotIds: null })];
    const unassigned = [person({ attendance: "PARTIAL", slotIds: [] })];
    expect(slotHeadcount(slots, groupA)).toEqual({ counts: [1, 2, 2, 1, 1, 1], unknown: 0 });
    expect(slotHeadcount(slots, groupB)).toEqual({ counts: [0, 1, 0, 0, 0, 1], unknown: 1 });
    expect(slotHeadcount(slots, unassigned)).toEqual({ counts: [0, 0, 0, 0, 0, 0], unknown: 0 });
    const everyone = slotHeadcount(slots, [...groupA, ...groupB, ...unassigned]);
    const parts = [groupA, groupB, unassigned].map((members) => slotHeadcount(slots, members).counts);
    expect(everyone.counts).toEqual(slots.map((_, index) => parts.reduce((sum, counts) => sum + counts[index], 0)));
  });
});

describe("askedFilters", () => {
  const words = { middle: "중그룹", cell: "셀" };
  const all = { middleGroup: true, cell: true, newcomer: true, words };
  it("keeps every 소속 filter for 수련회 and a missing type", () => {
    const none = { middleGroup: false, cell: false };
    expect(askedFilters("RETREAT", none)).toEqual(all);
    expect(askedFilters(null, none)).toEqual(all);
    expect(askedFilters("RETREAT", null)).toEqual(all);
  });

  it("shows no 소속 filter for another kind before its form has a setup", () => {
    expect(askedFilters("BIBLE_SCHOOL", null)).toEqual({ middleGroup: false, cell: false, newcomer: false, words });
    expect(askedFilters("WORKSHOP", undefined)).toEqual({ middleGroup: false, cell: false, newcomer: false, words });
  });

  it("shows only what another kind's form asks, with 새가족 following either answer", () => {
    expect(askedFilters("BIBLE_SCHOOL", { middleGroup: false, cell: false })).toEqual({ middleGroup: false, cell: false, newcomer: false, words });
    expect(askedFilters("CAMP", { middleGroup: false, cell: true })).toEqual({ middleGroup: false, cell: true, newcomer: true, words });
    // The board says what the form calls its units (#1320).
    expect(askedFilters("BIBLE_SCHOOL", { middleGroup: true, cell: false, middleGroupWord: "반" }).words).toEqual({ middle: "반", cell: "셀" });
  });
});
