import { describe, expect, it } from "vitest";
import type { PublishedSchedule, PublishedScheduleItem } from "../api/schedule";
import { buildPages, foldSides, questionsOf, type BookletSection } from "./bookletPages";
import { posterPlace } from "./coverArt";

const ALL: ReadonlySet<BookletSection> = new Set(["schedule", "sharing", "contacts"]);
const CONTACT = { name: "총괄", phone: "010-0000-0000", address: null };

function item(patch: Partial<PublishedScheduleItem>): PublishedScheduleItem {
  return {
    itemId: "a",
    day: 1,
    startTime: "19:00",
    endTime: null,
    endsNextDay: false,
    title: "예배",
    place: null,
    audience: "ALL",
    category: "WORSHIP",
    description: null,
    koreaTime: false,
    ...patch,
  };
}

function schedule(items: PublishedScheduleItem[]): PublishedSchedule {
  return {
    status: "PUBLISHED",
    publishedAt: "2027-01-01T00:00:00Z",
    days: [
      { day: 1, date: "2027-02-25", dayLabel: "2월 25일 (목)" },
      { day: 2, date: "2027-02-26", dayLabel: "2월 26일 (금)" },
    ],
    items,
  };
}

const kinds = (pages: { kind: string }[]) => pages.map((page) => page.kind);

describe("책자 쪽 나누기", () => {
  it("표지, 날마다 한 쪽, 나눔 질문, 메모, 비상 연락, 뒤표지 순서이고 쪽 수는 4의 배수다", () => {
    const pages = buildPages(
      {
        schedule: schedule([item({}), item({ day: 2 }), item({ day: 2, category: "GROUP", title: "조별 나눔", description: "1. 하나\n\n2) 둘" })]),
        contacts: [CONTACT],
      },
      ALL,
    );
    expect(kinds(pages)).toEqual(["cover", "day", "day", "sharing", "memo", "memo", "contacts", "back"]);
    expect(pages[3]).toMatchObject({ title: "조별 나눔", when: "2월 26일 (금) 19:00", questions: ["하나", "둘"], firstNumber: 1 });
  });

  it("조장과 운영진 일정은 싣지 않고, 그 일정의 설명도 질문으로 쓰지 않는다", () => {
    const pages = buildPages(
      {
        schedule: schedule([
          item({}),
          item({ audience: "LEADERS", category: "GROUP", description: "조장 질문" }),
          item({ day: 2, audience: "STAFF" }),
        ]),
        contacts: [],
      },
      ALL,
    );
    expect(kinds(pages)).toEqual(["cover", "day", "memo", "back"]);
    expect(pages[1]).toMatchObject({ items: [{ audience: "ALL" }] });
  });

  it("일정이 많은 날과 질문이 많은 모임은 다음 쪽으로 넘긴다", () => {
    const many = Array.from({ length: 25 }, (_, index) => item({ itemId: String(index) }));
    const questions = item({ category: "GROUP", description: "가\n나\n다\n라" });
    const pages = buildPages({ schedule: schedule([...many, questions]), contacts: [] }, ALL);
    const days = pages.filter((page) => page.kind === "day");
    expect(days.length).toBe(2);
    expect(days.flatMap((page) => page.items)).toHaveLength(26);
    expect(pages.filter((page) => page.kind === "sharing")).toMatchObject([
      { questions: ["가", "나", "다"], firstNumber: 1 },
      { questions: ["라"], firstNumber: 4 },
    ]);
  });

  it("끈 것은 빠진다", () => {
    expect(kinds(buildPages({ schedule: schedule([item({})]), contacts: [CONTACT] }, new Set()))).toEqual(["cover", "memo", "memo", "back"]);
  });

  it("질문 앞의 번호만 떼고 숫자로 시작하는 글은 그대로 둔다", () => {
    expect(questionsOf(item({ description: "Q1. 첫 질문\n 2) 둘째 \n3가지를 나눠 주세요." }))).toEqual(["첫 질문", "둘째", "3가지를 나눠 주세요."]);
  });
});

describe("접어 묶는 순서", () => {
  it("8쪽은 [8,1] [2,7] [6,3] [4,5]다", () => {
    expect(foldSides(8).map((side) => side.map((index) => index + 1))).toEqual([
      [8, 1],
      [2, 7],
      [6, 3],
      [4, 5],
    ]);
  });

  it("모든 쪽이 한 번씩 나온다", () => {
    expect(foldSides(16).flat().sort((a, b) => a - b)).toEqual(Array.from({ length: 16 }, (_, index) => index));
  });
});

describe("표지의 포스터 자리", () => {
  it("A 규격 포스터는 꽉 채우고, 다른 비율은 자르지 않고 가운데 놓는다", () => {
    const a4 = posterPlace(1131, 1600);
    expect(a4.x).toBeLessThanOrEqual(0);
    expect(a4.y).toBeLessThanOrEqual(0);
    const square = posterPlace(1000, 1000);
    expect(square).toMatchObject({ x: 0, width: square.height });
    expect(square.y).toBeGreaterThan(0);
  });
});
