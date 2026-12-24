import { describe, expect, it } from "vitest";
import { DEFAULT_WORDS, eventWords } from "../api/eventWords";
import { commonItems, NO_ANSWERS, otherClock, timeQuestions } from "./scheduleDraftAnswers";

const days = [
  { day: 1, date: "2027-02-01", dayLabel: "2월 1일 (월)" },
  { day: 2, date: "2027-02-06", dayLabel: "2월 6일 (토)" },
];

describe("새로 짜기 질문", () => {
  it("reads a flight on both clocks, over midnight and summer time too", () => {
    expect(otherClock("2027-02-01", "05:00", "Asia/Seoul", "Asia/Phnom_Penh")).toBe("오전 3:00");
    expect(otherClock("2027-02-01", "01:00", "Asia/Seoul", "Asia/Phnom_Penh")).toBe("전날 오후 11:00");
    expect(otherClock("2027-07-01", "14:00", "America/Los_Angeles", "Asia/Seoul")).toBe("다음 날 오전 6:00");
    expect(otherClock("2027-02-01", "", "Asia/Seoul", "Asia/Phnom_Penh")).toBeNull();
  });

  it("asks flights abroad and meeting times at home", () => {
    const abroad = timeQuestions({ timeZone: "Asia/Phnom_Penh" }, days, { ...NO_ANSWERS, endTime: "14:00" });
    expect(abroad.map((question) => [question.label, question.clock, question.other?.label, question.other?.time])).toEqual([
      ["가는 편", "한국 출발", "현지", null],
      ["오는 편", "현지 출발", "한국", "오후 4:00"],
    ]);
    expect(timeQuestions({}, days, NO_ANSWERS).map((question) => question.label)).toEqual(["모이는 시간", "마치는 시간"]);
  });

  it("offers common items in the event's own words", () => {
    expect(commonItems({}, DEFAULT_WORDS, 3)).toEqual(["집회", "조 모임", "특강", "레크리에이션", "자유 시간"]);
    expect(commonItems({ timeZone: "Asia/Phnom_Penh" }, eventWords({ meeting: "MEETING", group: "TEAM" }), 1)).toEqual(["전체 모임", "팀 모임", "봉사", "관광"]);
  });
});
