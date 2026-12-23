import { describe, expect, it } from "vitest";
import { DEFAULT_COLUMNS, type FormSetup } from "../../api/forms";
import { dayTableQuestions } from "./dayTableQuestions";
import { presetWording } from "./presetWording";

const DAYS = ["2027-01-09", "2027-01-10", "2027-01-17"];

function setup(attendance: Partial<FormSetup["attendance"]>, schedule: FormSetup["schedule"]): FormSetup {
  return {
    gender: false,
    middleGroup: false,
    cell: false,
    middleGroups: [],
    cells: [],
    attendance: { partial: false, worshipOnly: false, mode: "RANGE", ...attendance },
    schedule,
    transport: { groupBus: false, worshipShuttle: false, car: false, publicTransit: false, support: false, partialByTime: false },
  };
}

const SCHEDULE: FormSetup["schedule"] = [{ dinner: true, worship: true }, { breakfast: true, lunch: true }, {}];

describe("dayTableQuestions", () => {
  it("asks no one when every participant attends in full", () => {
    expect(dayTableQuestions(setup({}, SCHEDULE), DAYS, DEFAULT_COLUMNS, "예배", presetWording("RETREAT"))).toBeNull();
  });

  it("lists the arrival and departure slots by day, as the server words them", () => {
    const questions = dayTableQuestions(setup({ partial: true }, SCHEDULE), DAYS, DEFAULT_COLUMNS, "예배", presetWording("RETREAT"));
    expect(questions).toEqual([
      {
        title: "수련회장에 언제 도착하나요?",
        days: [
          { day: "1월 9일 (토)", items: ["저녁부터", "예배부터"] },
          { day: "1월 10일 (일)", items: ["아침부터", "점심부터"] },
        ],
      },
      {
        title: "수련회장에서 언제 출발하나요?",
        days: [
          { day: "1월 9일 (토)", items: ["저녁까지", "예배까지"] },
          { day: "1월 10일 (일)", items: ["아침까지", "점심까지"] },
        ],
      },
    ]);
  });

  it("offers only the days with a checked cell when partial attendees pick days", () => {
    const questions = dayTableQuestions(setup({ partial: true, mode: "DAYS" }, SCHEDULE), DAYS, DEFAULT_COLUMNS, "예배", presetWording("BIBLE_SCHOOL"));
    expect(questions).toEqual([{ title: "참석하는 날짜를 모두 골라 주세요", days: [{ day: null, items: ["1월 9일 (토)", "1월 10일 (일)"] }] }]);
  });

  it("offers each day's checked cells when the operator asks them too (DEC-147)", () => {
    const questions = dayTableQuestions(setup({ partial: true, mode: "DAY_SLOTS" }, SCHEDULE), DAYS, DEFAULT_COLUMNS, "예배", presetWording("BIBLE_SCHOOL"));
    expect(questions).toEqual([
      {
        title: "참석할 프로그램과 식사를 선택해 주세요",
        days: [
          { day: "1월 9일 (토)", items: ["저녁", "예배"] },
          { day: "1월 10일 (일)", items: ["아침", "점심"] },
        ],
      },
    ]);
  });

  it("has no choices when no cell is checked", () => {
    const questions = dayTableQuestions(setup({ partial: true, mode: "DAYS" }, [{}, {}, {}]), DAYS, DEFAULT_COLUMNS, "예배", presetWording("BIBLE_SCHOOL"));
    expect(questions).toEqual([{ title: "참석하는 날짜를 모두 골라 주세요", days: [] }]);
  });
});
