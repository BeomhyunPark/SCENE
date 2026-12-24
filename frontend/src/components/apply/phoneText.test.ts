import { describe, expect, it } from "vitest";
import { formatPhoneInput, isPhoneNumber } from "./phoneText";

describe("phone text", () => {
  it("keeps digits and hyphenates while typing", () => {
    expect(formatPhoneInput("010")).toBe("010");
    expect(formatPhoneInput("0101")).toBe("010-1");
    expect(formatPhoneInput("01012345678")).toBe("010-1234-5678");
    expect(formatPhoneInput("010-1234-567")).toBe("010-1234-567");
    expect(formatPhoneInput("010 abc 1234")).toBe("010-1234");
    expect(formatPhoneInput("0212345678")).toBe("02-1234-5678");
    expect(formatPhoneInput("021234567")).toBe("02-123-4567");
    expect(formatPhoneInput("0311234567")).toBe("031-123-4567");
    expect(formatPhoneInput("15881234")).toBe("1588-1234");
  });

  it("leaves a number from abroad and a too long one unhyphenated", () => {
    expect(formatPhoneInput("+1 (415) 555-0100")).toBe("+1 415 555-0100");
    expect(formatPhoneInput("010123456789")).toBe("010123456789");
  });

  it("accepts whole numbers only", () => {
    expect(isPhoneNumber("010-1234-5678")).toBe(true);
    expect(isPhoneNumber("+81 90 1234 5678")).toBe(true);
    expect(isPhoneNumber("1234")).toBe(false);
    expect(isPhoneNumber("010-1234")).toBe(false);
  });
});
