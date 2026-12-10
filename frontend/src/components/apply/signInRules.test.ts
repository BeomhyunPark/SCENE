import { describe, expect, it } from "vitest";
import { birthDateInput, birthDateProblem, lockWait } from "./signInRules";

describe("birth date rules (DEC-121 §5)", () => {
  const today = new Date(2026, 11, 8);

  it("takes eight digits of a real past day like the server", () => {
    expect(birthDateProblem("20050315", today)).toBeNull();
    expect(birthDateProblem("20000229", today)).toBeNull();
    expect(birthDateProblem("20261208", today)).toBeNull();
    expect(birthDateProblem("2005031", today)).toMatch(/8자리/);
    expect(birthDateProblem("20050230", today)).toMatch(/다시 확인/);
    expect(birthDateProblem("19990229", today)).toMatch(/다시 확인/);
    expect(birthDateProblem("18991231", today)).toMatch(/다시 확인/);
    expect(birthDateProblem("20261209", today)).toMatch(/다시 확인/);
  });

  it("keeps only digits so dots and dashes are fine", () => {
    expect(birthDateInput("2005.03.15")).toBe("20050315");
    expect(birthDateInput("2005-03-15 ")).toBe("20050315");
    expect(birthDateInput("200503150")).toBe("20050315");
  });

  it("says how long a lock lasts in minutes or hours", () => {
    expect(lockWait(300)).toBe("5분");
    expect(lockWait(1800)).toBe("30분");
    expect(lockWait(86_400)).toBe("24시간");
    expect(lockWait(undefined)).toBe("잠시");
  });
});
