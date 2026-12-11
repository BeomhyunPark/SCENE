import { describe, expect, it } from "vitest";
import type { FormField } from "../../api/forms";
import { hyphenateMobile, isMobile, isName, problemFor } from "./answerModel";

const field = (systemKey: string): FormField =>
  ({
    fieldId: systemKey,
    kind: "SYSTEM",
    systemKey,
    label: systemKey,
    answerType: "SHORT_TEXT",
    required: true,
    config: { maxLength: 50 },
    position: 0,
  }) as unknown as FormField;

describe("name and phone rules", () => {
  it("takes names in any script and refuses digits, symbols and lone jamo", () => {
    for (const good of ["김", "김하늘", "남궁 민수", "John Smith", "Mary-Jane O'Neil", "山田太郎", "José"]) {
      expect(isName(good)).toBe(true);
    }
    for (const bad of ["김철수2", "ㅋㅋ", "김ㅋ", "!!!", "김@", "- 김"]) {
      expect(isName(bad)).toBe(false);
    }
  });

  it("takes only a 010 mobile number", () => {
    expect(isMobile("010-1234-5678")).toBe(true);
    expect(isMobile("01012345678")).toBe(true);
    for (const bad of ["010-123-4567", "010-1234-567", "011-123-4567", "02-123-4567"]) {
      expect(isMobile(bad)).toBe(false);
    }
  });

  it("puts hyphens in as the number is typed", () => {
    expect(hyphenateMobile("010")).toBe("010");
    expect(hyphenateMobile("0101")).toBe("010-1");
    expect(hyphenateMobile("01012345")).toBe("010-1234-5");
    expect(hyphenateMobile("010-1234-56789")).toBe("010-1234-5678");
  });

  it("leaves a stored name or phone alone when it is not changed", () => {
    expect(problemFor(field("NAME"), { text: "김철수2" })).not.toBeNull();
    expect(problemFor(field("NAME"), { text: "김철수2" }, { text: "김철수2" })).toBeNull();
    expect(problemFor(field("PHONE"), { text: "1234" }, { text: "1234" })).toBeNull();
    expect(problemFor(field("PHONE"), { text: "010-1234-5678" })).toBeNull();
  });
});
