import { describe, expect, it } from "vitest";
import { lastActiveLabel } from "./lastActiveLabel";

const NOW = Date.parse("2026-12-10T12:00:00Z");
const ago = (ms: number) => new Date(NOW - ms).toISOString();
const MINUTE = 60_000;

describe("lastActiveLabel (#955)", () => {
  it("says 접속 기록 없음 without a time", () => {
    expect(lastActiveLabel(null, NOW)).toEqual({ online: false, text: "접속 기록 없음" });
    expect(lastActiveLabel(undefined, NOW)).toEqual({ online: false, text: "접속 기록 없음" });
  });

  it("is 접속 중 for 5 minutes, including a time slightly ahead of this device", () => {
    expect(lastActiveLabel(ago(0), NOW)).toEqual({ online: true, text: "접속 중" });
    expect(lastActiveLabel(ago(5 * MINUTE - 1), NOW)).toEqual({ online: true, text: "접속 중" });
    expect(lastActiveLabel(ago(-30_000), NOW)).toEqual({ online: true, text: "접속 중" });
  });

  it("counts minutes, hours and days after that", () => {
    expect(lastActiveLabel(ago(5 * MINUTE), NOW).text).toBe("5분 전");
    expect(lastActiveLabel(ago(59 * MINUTE + 59_000), NOW).text).toBe("59분 전");
    expect(lastActiveLabel(ago(60 * MINUTE), NOW).text).toBe("1시간 전");
    expect(lastActiveLabel(ago(23 * 60 * MINUTE + 59 * MINUTE), NOW).text).toBe("23시간 전");
    expect(lastActiveLabel(ago(24 * 60 * MINUTE), NOW).text).toBe("1일 전");
    expect(lastActiveLabel(ago(40 * 24 * 60 * MINUTE), NOW).text).toBe("40일 전");
  });
});
