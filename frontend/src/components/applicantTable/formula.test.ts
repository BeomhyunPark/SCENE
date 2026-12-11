import { describe, expect, it, vi } from "vitest";
import { closeParens, columnIndex, columnLetter, criterion, evaluate, formulaRefs, pointRef, quoteSheet, refColorIndexes, refSlot, shiftFormula, type Scalar } from "./formula";

/** A 3×4 sheet: A = name, B = number, C = paid. */
const cells: Scalar[][] = [
  ["김하나", 10, "입금"],
  ["박둘", 20, null],
  ["이셋", 30, "입금"],
  ["최넷", "12 명", "미입금"],
];
const resolver = { rowCount: cells.length, colCount: 3, cell: (c: number, r: number) => cells[r]?.[c] ?? null };
const run = (source: string) => evaluate(source, resolver);

describe("sheet formulas", () => {
  it("converts column letters both ways", () => {
    expect(columnLetter(0)).toBe("A");
    expect(columnLetter(25)).toBe("Z");
    expect(columnLetter(26)).toBe("AA");
    expect(columnIndex("AB")).toBe(27);
  });

  it("does arithmetic with precedence, percent, text joins and comparisons", () => {
    expect(run("1+2*3")).toBe(7);
    expect(run("(1+2)*3")).toBe(9);
    expect(run("2^3^2")).toBe(512);
    expect(run("-B1+5")).toBe(-5);
    expect(run("50%")).toBe(0.5);
    expect(run('A1&"님"')).toBe("김하나님");
    expect(run("B2>B1")).toBe(true);
    expect(run("1/0")).toEqual({ error: "#DIV/0!" });
  });

  it("sums, counts and averages ranges and whole columns", () => {
    expect(run("SUM(B1:B3)")).toBe(60);
    // "12 명" is text: a range adds numbers only.
    expect(run("SUM(B:B)")).toBe(60);
    expect(run("AVERAGE(B1:B3)")).toBe(20);
    expect(run("COUNTA(C:C)")).toBe(3);
    expect(run("COUNTBLANK(C1:C4)")).toBe(1);
    expect(run('COUNTIF(C:C,"입금")')).toBe(2);
    expect(run('COUNTIF(B:B,">=20")')).toBe(2);
    expect(run('COUNTIF(A:A,"*둘")')).toBe(1);
    expect(run('SUMIF(C1:C4,"입금",B1:B4)')).toBe(40);
    expect(run('COUNTIFS(C:C,"입금",B:B,">10")')).toBe(1);
    expect(run("MAX(B:B)")).toBe(30);
  });

  it("branches, looks up and handles text", () => {
    expect(run('IF(C2="","미입금","입금")')).toBe("미입금");
    expect(run('IFERROR(1/0,"없음")')).toBe("없음");
    expect(run('VLOOKUP("박둘",A1:C4,2,FALSE)')).toBe(20);
    expect(run('XLOOKUP("이셋",A:A,B:B)')).toBe(30);
    expect(run('LEFT(A1,1)&LEN(A3)')).toBe("김2");
    expect(run('TEXTJOIN(", ",TRUE,C1:C4)')).toBe("입금, 입금, 미입금");
    expect(run("ROUND(2/3,2)")).toBe(0.67);
  });

  it("reports unknown names and broken formulas as errors", () => {
    expect(run("NOPE(1)")).toEqual({ error: "#NAME?" });
    expect(run("SUM(1")).toEqual({ error: "#ERROR!" });
    expect(run("Z99")).toEqual({ error: "#REF!" });
  });

  it("moves relative references with the fill handle and keeps $ references", () => {
    expect(shiftFormula("=B2*$C$1+B:B", 0, 3)).toBe("=B5*$C$1+B:B");
    expect(shiftFormula("=SUM(A1:A3)", 1, 0)).toBe("=SUM(B1:B3)");
    expect(shiftFormula("=A1", 0, -1)).toBe("=#REF!");
  });

  it("reads COUNTIF criteria like Sheets", () => {
    expect(criterion("<>입금")("입금")).toBe(false);
    expect(criterion("")(null)).toBe(true);
    expect(criterion(">5")("12")).toBe(true);
    expect(criterion(5)(5)).toBe(true);
  });
});

describe("references to other tabs (#855)", () => {
  const other: Scalar[][] = [
    ["1호차", 4],
    ["2호차", 5],
  ];
  const otherResolver = { rowCount: 2, colCount: 2, cell: (c: number, r: number) => other[r]?.[c] ?? null };
  const linked = { ...resolver, sheet: (name: string) => (name === "차량 배정" || name === "참가자" ? otherResolver : null) };
  const run2 = (source: string) => evaluate(source, linked);

  it("reads a quoted or plain tab name, single cells, ranges and whole columns", () => {
    expect(run2("'차량 배정'!B1")).toBe(4);
    expect(run2("SUM('차량 배정'!B1:B2)")).toBe(9);
    expect(run2("SUM(참가자!B:B)+B1")).toBe(19);
    expect(run2("COUNTA(참가자!A:A)")).toBe(2);
  });

  it("is #REF! for a tab that does not exist, and an error for a range across two tabs", () => {
    expect(run2("SUM(없는탭!A:A)")).toEqual({ error: "#REF!" });
    expect(run("참가자!A1")).toEqual({ error: "#REF!" });
    expect(run2("SUM(참가자!A1:'차량 배정'!B2)")).toEqual({ error: "#ERROR!" });
  });

  it("keeps the tab name when a formula moves", () => {
    expect(shiftFormula("='차량 배정'!A1+참가자!C:C+B2", 1, 1)).toBe("='차량 배정'!B2+참가자!D:D+C3");
    expect(shiftFormula("=SUM('차량 배정'!A1:B2)", 0, 1)).toBe("=SUM('차량 배정'!A2:B3)");
  });

  it("quotes names that need it", () => {
    expect(quoteSheet("참가자")).toBe("참가자");
    expect(quoteSheet("차량 배정")).toBe("'차량 배정'");
    expect(quoteSheet("A1")).toBe("'A1'");
    expect(quoteSheet("2일차")).toBe("'2일차'");
  });
});

describe("UNIQUE (#869)", () => {
  /** A = room, B = transport; row 5 empty, row 4 differs only by case and spaces. */
  const rooms: Scalar[][] = [
    ["301호", "버스"],
    ["302호", "자차"],
    ["301호", "버스"],
    [" 301호 ", "버스"],
    [null, null],
    ["303호", null],
  ];
  const sheet = { rowCount: rooms.length, colCount: 2, cell: (c: number, r: number) => rooms[r]?.[c] ?? null };

  it("lists the different values in first-seen order, blanks and repeats left out", async () => {
    const { evaluateAll } = await import("./formula");
    expect(evaluateAll("UNIQUE(A:A)", sheet)).toEqual([["301호"], ["302호"], ["303호"]]);
    expect(evaluateAll("UNIQUE(A1:B6)", sheet)).toEqual([
      ["301호", "버스"],
      ["302호", "자차"],
      ["303호", null],
    ]);
    // A cell takes the first value; the sheet spills the rest.
    expect(evaluate("UNIQUE(A:A)", sheet)).toBe("301호");
  });

  it("counts and sizes like Sheets when nested", () => {
    expect(evaluate("COUNTA(UNIQUE(A:A))", sheet)).toBe(3);
    expect(evaluate("ROWS(UNIQUE(A:A))", sheet)).toBe(3);
    expect(evaluate('COUNTIF(A:A,"301호")', sheet)).toBe(3);
  });

  it("is a blank for an empty range and an error for a wrong call", async () => {
    const { evaluateAll } = await import("./formula");
    const empty = { rowCount: 2, colCount: 1, cell: () => null };
    expect(evaluateAll("UNIQUE(A:A)", empty)).toEqual([[null]]);
    expect(evaluate("UNIQUE()", sheet)).toEqual({ error: "#N/A" });
  });

  it("knows which formulas spill: only a formula that is the call", async () => {
    const { spills } = await import("./formula");
    expect(spills("UNIQUE(참가자!H:H)")).toBe(true);
    expect(spills(" unique(A:A) ")).toBe(true);
    expect(spills("COUNTA(UNIQUE(A:A))")).toBe(false);
    expect(spills("SUM(A:A)")).toBe(false);
    expect(spills("UNIQUE(")).toBe(false);
  });

  it("reads #SPILL! as an error literal", () => {
    expect(evaluate("#SPILL!", sheet)).toEqual({ error: "#SPILL!" });
  });
});

describe("pointing at cells while a formula is typed (#946)", () => {
  it("takes a reference only where one can go", () => {
    expect(refSlot("=", 1)).toBe(true);
    expect(refSlot("=SUM(", 5)).toBe(true);
    expect(refSlot("=A1+", 4)).toBe(true);
    expect(refSlot("=IF(D9=", 7)).toBe(true);
    expect(refSlot("=A1:", 4)).toBe(true);
    expect(refSlot("=A1, ", 5)).toBe(true);
    expect(refSlot("=A1", 3)).toBe(false);
    expect(refSlot("=SUM(A1)", 8)).toBe(false);
    expect(refSlot('=IF(D9="', 8)).toBe(false);
    expect(refSlot("text", 4)).toBe(false);
  });

  it("replaces the reference a click just put in instead of adding more", () => {
    const start = '=IF(D9="","",COUNTIF(참가자!G:G,';
    let state = pointRef(start, start.length, "D9", null)!;
    expect(state.text).toBe('=IF(D9="","",COUNTIF(참가자!G:G,D9');
    for (const ref of ["F9", "F10", "F8", "G8"]) state = pointRef(state.text, state.pointed.end, ref, state.pointed)!;
    expect(state.text).toBe('=IF(D9="","",COUNTIF(참가자!G:G,G8');
    // A range and another tab's column go in the same place.
    state = pointRef(state.text, state.pointed.end, "D9:D12", state.pointed)!;
    state = pointRef(state.text, state.pointed.end, "참가자!G:G", state.pointed)!;
    expect(state.text).toBe('=IF(D9="","",COUNTIF(참가자!G:G,참가자!G:G');
  });

  it("adds a new reference after an operator is typed, and refuses after a typed value", () => {
    const first = pointRef("=", 1, "A1", null)!;
    const typed = first.text + "+";
    expect(pointRef(typed, typed.length, "B2", null)?.text).toBe("=A1+B2");
    // The caret moved away from the pointed reference: no replacing it.
    expect(pointRef("=A1+5", 5, "B2", { start: 1, end: 3 })).toBeNull();
    // Inserted in the middle, where the caret is.
    expect(pointRef("=SUM()", 5, "C3", null)?.text).toBe("=SUM(C3)");
  });

  it("finds the references of a half-typed formula, with their tabs and colours", () => {
    const text = `=IF(D9="","",COUNTIF(참가자!G:G,D9))+'차량 배정'!A1:B2+LOG10(5)+"E5"+$c$3`;
    const marks = formulaRefs(text);
    expect(marks.map((mark) => text.slice(mark.start, mark.end))).toEqual(["D9", "참가자!G:G", "D9", "'차량 배정'!A1:B2", "$c$3"]);
    expect(marks[1]).toMatchObject({ sheet: "참가자", c1: 6, c2: 6, r1: null });
    expect(marks[3]).toMatchObject({ sheet: "차량 배정", c1: 0, c2: 1, r1: 0, r2: 1 });
    expect(refColorIndexes(marks)).toEqual([0, 1, 0, 2, 3]);
    expect(formulaRefs('=SUM(A1:A3)+"unclosed B2')).toHaveLength(1);
    expect(formulaRefs("A1")).toEqual([]);
  });

  it("gives TODAY as the Seoul date, even before 09:00 KST when UTC is still the day before (#1029)", () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-12-09T23:00:00Z")); // 2026-12-10 08:00 KST
      expect(run("TODAY()")).toBe("2026-12-10");
      vi.setSystemTime(new Date("2026-12-10T14:59:00Z")); // 2026-12-10 23:59 KST
      expect(run("TODAY()")).toBe("2026-12-10");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("closing brackets left open on save", () => {
  it("closes the open brackets of a formula and leaves the rest as typed", () => {
    expect(closeParens("=SUM(J3:J5")).toBe("=SUM(J3:J5)");
    expect(closeParens("=SUM('명단'!J3:J5")).toBe("=SUM('명단'!J3:J5)");
    expect(closeParens("=ROUND(AVERAGE(A1:A3")).toBe("=ROUND(AVERAGE(A1:A3))");
    expect(closeParens("=SUM(A1:A3)")).toBe("=SUM(A1:A3)");
    expect(closeParens('=COUNTIF(A1:A3, "(")')).toBe('=COUNTIF(A1:A3, "(")');
    expect(closeParens('=CONCAT("a')).toBe('=CONCAT("a');
    expect(closeParens("(메모")).toBe("(메모");
  });
});
