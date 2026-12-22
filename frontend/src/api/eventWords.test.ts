import { describe, expect, it } from "vitest";
import { eventKind } from "./eventKinds";
import {
  DEFAULT_WORD_KEYS,
  eventWords,
  josa,
  nameSearchExample,
  parseWordKeys,
  plain,
  say,
  sayer,
  sayMeeting,
} from "./eventWords";

const school = eventWords({
  cohort: "AGE",
  meeting: "WORSHIP",
  group: "CLASS",
});
const trip = eventWords({
  cohort: "COHORT",
  meeting: "MEETING",
  group: "TEAM",
});

describe("event words (#1302)", () => {
  it("leaves every sentence as it was with 또래·집회·조", () => {
    const text = "조장이 조원 3명을 1조로 옮겼어요. 또래와 집회는 그대로예요.";
    expect(say(text, eventWords(DEFAULT_WORD_KEYS))).toBe(text);
    expect(plain`${"조민수"} 조장이에요`).toBe("조민수 조장이에요");
  });

  it("says the event's words and fits the particle after each", () => {
    expect(say("조장이 정해지면 조원에게 알려요.", school)).toBe(
      "교사가 정해지면 반원에게 알려요.",
    );
    expect(say("부조장으로 정했어요", school)).toBe("보조 교사로 정했어요");
    expect(say("1조로 옮겼어요", school)).toBe("1반으로 옮겼어요");
    expect(say("조가 없어요", trip)).toBe("팀이 없어요");
    expect(say("또래를 적어 주세요", school)).toBe("나이를 적어 주세요");
    expect(say("집회만 참석", school)).toBe("예배만 참석");
    expect(say("조 편성", trip)).toBe("팀 편성");
  });

  it("does not touch a 조 inside another word", () => {
    expect(say("조건에 맞는 조가 없어요", school)).toBe(
      "조건에 맞는 반이 없어요",
    );
    expect(say("강조, 구조, 조정, 조회, 조기 귀가", school)).toBe(
      "강조, 구조, 조정, 조회, 조기 귀가",
    );
  });

  it("never changes what a person typed", () => {
    const t = sayer(school);
    expect(t`${"조은별"} 조장으로 정했어요`).toBe("조은별 교사로 정했어요");
    expect(t`${"찬양조"}에 넣었어요`).toBe("찬양조에 넣었어요");
    expect(t("조원 없음")).toBe("반원 없음");
  });

  it("fits particles by the last syllable", () => {
    expect(josa("반", "가")).toBe("반이");
    expect(josa("팀장", "를")).toBe("팀장을");
    expect(josa("교사", "으로")).toBe("교사로");
    expect(josa("세션", "이에요")).toBe("세션이에요");
    expect(sayMeeting("집회가 있는 날", "모임")).toBe("모임이 있는 날");
  });

  it("calls the operators' teams 운영팀 only while the groups are 팀 too", () => {
    const both = eventWords({ cohort: "COHORT", meeting: "MEETING", group: "TEAM" }, true);
    expect(say("조를 나누고 팀마다 할 일을 나눠요", both)).toBe("팀을 나누고 운영팀마다 할 일을 나눠요");
    expect(say("팀이 없어요", both)).toBe("운영팀이 없어요");
    expect(sayer(both)`${"찬양팀"} 팀장`).toBe("찬양팀 팀장");
    expect(say("팀이 없어요", trip)).toBe("팀이 없어요");
    expect(say("팀이 없어요", eventWords({ cohort: "AGE", meeting: "WORSHIP", group: "CLASS" }, true))).toBe("팀이 없어요");
  });

  it("reads missing or unknown words as the defaults", () => {
    expect(parseWordKeys(undefined)).toEqual(DEFAULT_WORD_KEYS);
    expect(
      parseWordKeys({ cohort: "AGE", meeting: "NOPE", group: "CLASS" }),
    ).toEqual({ cohort: "AGE", meeting: "GATHERING", group: "CLASS" });
  });

  it("keeps 수련회 and the kind-less event on 또래·집회·조", () => {
    expect(eventKind("RETREAT").words).toEqual(DEFAULT_WORD_KEYS);
    expect(eventKind(null).words).toEqual(DEFAULT_WORD_KEYS);
    expect(eventKind("BIBLE_SCHOOL").words).toEqual({
      cohort: "AGE",
      meeting: "WORSHIP",
      group: "CLASS",
    });
  });
});

describe("name search hint", () => {
  it("shows the kind of answer the event's 또래 question takes", () => {
    expect(nameSearchExample(eventWords(DEFAULT_WORD_KEYS))).toBe("예: 김하늘, 94");
    expect(nameSearchExample(school)).toBe("예: 김하늘, 6");
  });
});
