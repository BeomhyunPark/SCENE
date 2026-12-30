import { describe, expect, it } from "vitest";
import { CELL, NO_LABELS, coverBoxes, coverText, covered, learn, linesOf, textLines, uncover, type PlanLine } from "./planMask";

const learned = (text: string) => learn([textLines(text)], NO_LABELS);
const names = (text: string) => learned(text).names;

/** A row of a table: each cell's text at its x, letters 10 wide and 12 high. */
function row(y: number, ...cells: [number, string][]) {
  return cells.map(([x0, text]) => ({ text, x0, x1: x0 + text.length * 10, y0: y, y1: y + 12 }));
}

describe("people in a plan", () => {
  it("finds a name by the title after it", () => {
    expect(names("말씀 한지훈 목사, 찬양 오민재간사\n서강민 담임목사와 김 하 늘 집사")).toEqual(["한지훈", "오민재", "서강민", "김하늘"]);
  });

  it("finds a name by the role before it", () => {
    expect(names("총괄: 박서준, 이도윤 / 최은서 권사\n강사 서강민")).toEqual(["최은서", "박서준", "이도윤", "서강민"]);
  });

  it("finds a name beside a phone number", () => {
    expect(names("정예린 010-1234-5678\n수양관 관리실 031-555-0199\n010-2222-3333 (문소율)")).toEqual(["정예린", "문소율"]);
  });

  it("takes ordinary words for no one", () => {
    expect(names("안수 집사, 원로 목사, 주일학교 교사, 고등부 교사\n강사 섭외, 강사 소개, 담당: 방송팀\n담당 정하기\n조장 신청서\n문의: 신청 마감 뒤에는 어려워요")).toEqual([]);
  });

  it("finds the names of a 담당 column, and only of that column", () => {
    const lines = linesOf([
      ...row(0, [0, "할 일"], [200, "기한"], [400, "담당"]),
      ...row(30, [0, "버스 예약"], [200, "6/25"], [395, "임도현"]),
      ...row(60, [0, "조편성"], [200, "7/23"], [395, "진행팀"]),
      ...row(90, [0, "정예린"], [200, "7/30"], [395, "문소율"]),
    ]);
    expect(lines[1]!.text).toBe(["버스 예약", "6/25", "임도현"].join(CELL));
    expect(learn([lines], NO_LABELS).names).toEqual(["임도현", "문소율"]);
  });

  it("leaves the words of a sentence that runs under a heading, or beside a word of the body", () => {
    const lines = linesOf([
      ...row(0, [0, "총괄"], [100, "한지훈 목사"]),
      ...row(30, [0, "예산"], [100, "960만 원"]),
      ...row(60, [0, "이웃과 함께 어울리고 새로 온 가정이 공동체에 자리 잡도록 돕는다."]),
      ...row(90, [0, "기한"], [100, "할 일"], [300, "담 당"]),
      ...row(120, [0, "5/21"], [100, "강사 섭외"], [300, "한지훈"]),
      ...row(150, [0, "7/9"], [100, "선택 활동 재료 사기"], [280, "오민재·백은주"]),
    ]);
    expect(learn([lines], NO_LABELS).names).toEqual(["한지훈", "오민재", "백은주"]);
  });

  it("finds contacts and account numbers, but neither dates nor hours", () => {
    expect(learned("문의 010-1234-5678, plan@church.org\n계좌 110-234-567890\n2026-08-06 ~ 2026.08.08\n1600-1730 조별 모임\n대표 1588-1234").contacts).toEqual([
      "010-1234-5678",
      "plan@church.org",
      "110-234-567890",
      "1588-1234",
    ]);
  });
});

describe("covering and putting back", () => {
  const plan = "총괄 한지훈 목사 010-1234-5678\n저녁집회 (한지훈)\n찬양 서율 간사, 서율이네 텃밭";
  const labels = learned(plan);

  it("covers every place a person is, and gives the same words back", () => {
    const sent = coverText(plan, labels);
    expect(sent).toBe("총괄 [이름1] 목사 [연락처1]\n저녁집회 ([이름1])\n찬양 [이름2] 간사, 서율이네 텃밭");
    expect(uncover(sent, labels)).toBe(plan);
  });

  it("reads a label the AI wrote without its brackets, and leaves a number nobody has", () => {
    expect(uncover("이름1 목사, [이름 2], [이름9], 연락처1", labels)).toBe("한지훈 목사, 서율, [이름9], 010-1234-5678");
  });

  it("keeps the numbers when more is learned", () => {
    const more = learn([textLines("작성자: 김하늘"), textLines("한지훈 목사")], labels);
    expect(more.names).toEqual(["한지훈", "서율", "김하늘"]);
    expect(covered("김하늘 한지훈", more).map(({ label }) => label)).toEqual(["이름3", "이름1"]);
  });
});

describe("boxes on a page", () => {
  it("covers a name split into letters", () => {
    const lines: PlanLine[] = linesOf([
      { text: "한", x0: 100, x1: 112, y0: 50, y1: 62 },
      { text: "지훈", x0: 112, x1: 136, y0: 50, y1: 62 },
      { text: " 목사", x0: 136, x1: 164, y0: 50, y1: 62 },
    ]);
    expect(lines[0]!.text).toBe("한지훈 목사");
    const [box] = coverBoxes(lines, learn([lines], NO_LABELS), 1000, 1400);
    expect(box).toMatchObject({ label: "이름1" });
    expect(box!.x).toBeLessThan(100);
    expect(box!.x + box!.w).toBeGreaterThan(136);
    expect(box!.x + box!.w).toBeLessThan(142);
  });

  it("covers a contact in the middle of a sentence, not the sentence", () => {
    const lines = linesOf([{ text: "문의 010-1234-5678 총무실", x0: 0, x1: 300, y0: 0, y1: 20 }]);
    const [box] = coverBoxes(lines, learn([lines], NO_LABELS), 1000, 1400);
    expect(box!.label).toBe("연락처1");
    expect(box!.x).toBeGreaterThan(20);
    expect(box!.x + box!.w).toBeLessThan(260);
  });
});
