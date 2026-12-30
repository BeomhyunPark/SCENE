import { describe, expect, it } from "vitest";
import { isCheckInQr } from "../api/checkIns";
import { isApiError } from "../api/errors";
import { NOT_PRACTICE, practiceOpen, practiceRoster, practise, PRACTICE_VISITORS, type PracticeRecords } from "./fieldPractice";

const SHOWS = { groups: true, rooms: true };
const NONE: PracticeRecords = new Map();
const code = (id: string) => PRACTICE_VISITORS.find((visitor) => visitor.ids.includes(id))!.code!;
const scan = (records: PracticeRecords, value: string) =>
  practise(records, { kind: "check-in", mode: "QR", code: value }, "봉사자", SHOWS);

describe("접수 연습 (DEC-192)", () => {
  it("is open only until the event takes real check-ins", () => {
    expect(practiceOpen("DRAFT", null)).toBe(true);
    expect(practiceOpen("ACTIVE", "BEFORE_START_DATE")).toBe(true);
    expect(practiceOpen("ACTIVE", null)).toBe(false);
    expect(practiceOpen("ACTIVE", "AFTER_END_DATE")).toBe(false);
    expect(practiceOpen("ENDED", null)).toBe(false);
    expect(practiceOpen("ARCHIVED", null)).toBe(false);
  });

  it("uses QR values the scanner accepts, one per visitor", () => {
    const codes = PRACTICE_VISITORS.flatMap((visitor) => (visitor.code ? [visitor.code] : []));
    expect(codes.every(isCheckInQr)).toBe(true);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it("checks a person in once and says so the second time", () => {
    const first = scan(NONE, code("p1"));
    expect(first.delivery).toMatchObject({ kind: "done", value: { result: "CHECKED_IN", participant: { name: "김하늘" } } });
    const second = scan(first.records, code("p1"));
    expect(second.delivery).toMatchObject({ kind: "done", value: { result: "ALREADY_CHECKED_IN" } });
    expect(practiceRoster(second.records, SHOWS).filter((item) => item.checkIn?.status === "CHECKED_IN")).toHaveLength(1);
  });

  it("refuses a withdrawn person and a QR from outside the practice, with nothing recorded", () => {
    for (const [value, reason] of [
      [code("p4"), "APPLICATION_NOT_SUBMITTED"],
      ["SCENE-CI1.real", NOT_PRACTICE],
    ]) {
      const { records, delivery } = scan(NONE, value);
      expect(records.size).toBe(0);
      expect(delivery.kind === "refused" && isApiError(delivery.error) && delivery.error.extensions.reason).toBe(reason);
    }
  });

  it("checks a family in with one QR", () => {
    const { records } = practise(NONE, { kind: "check-in-batch", mode: "QR", code: code("p5") }, null, SHOWS);
    expect([...records.keys()]).toEqual(["p5", "p6"]);
  });

  it("leaves out the room when the event does not use 숙소", () => {
    const { delivery } = practise(NONE, { kind: "check-in", mode: "QR", code: code("p1") }, null, { groups: false, rooms: false });
    expect(delivery).toMatchObject({ value: { room: null } });
    expect(practiceRoster(NONE, { groups: false, rooms: false }).every((item) => item.room === null)).toBe(true);
  });
});
