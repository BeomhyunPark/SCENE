import { describe, expect, it } from "vitest";
import type { FormField } from "../../api/forms";
import { applySections } from "./applySections";
import { eventPeriod } from "./eventPeriod";

function field(fieldId: string, keys: { systemKey?: string; presetKey?: string } = {}): FormField {
  return {
    fieldId,
    kind: keys.systemKey ? "SYSTEM" : "CUSTOM",
    systemKey: keys.systemKey ?? null,
    label: fieldId,
    position: 0,
    answerType: "SHORT_TEXT",
    required: false,
    description: null,
    config: {},
    showWhen: null,
    hidden: false,
    presetKey: keys.presetKey ?? null,
    presetActive: null,
  };
}

const ids = (sections: ReturnType<typeof applySections>) => sections.map((section) => [section.key, section.fields.map((item) => item.fieldId)]);

describe("apply cards", () => {
  it("puts each question in its card, an added question with the one before it, and 확인 last", () => {
    const shown = [
      field("name", { systemKey: "NAME" }),
      field("grade"),
      field("attendance", { presetKey: "ATTENDANCE" }),
      field("consent", { presetKey: "CONSENT" }),
      field("allergy"),
      field("in", { presetKey: "TRANSPORT_IN" }),
    ];
    expect(ids(applySections(shown, true))).toEqual([
      ["PERSON", ["name", "grade"]],
      ["SCHEDULE", ["attendance"]],
      ["MORE", ["allergy"]],
      ["TRAVEL", ["in"]],
      ["CONFIRM", ["consent"]],
    ]);
  });

  it("keeps 확인 for the birth date alone, and drops it with Kakao when there is no consent", () => {
    const shown = [field("name", { systemKey: "NAME" })];
    expect(ids(applySections(shown, true))).toEqual([["PERSON", ["name"]], ["CONFIRM", []]]);
    expect(ids(applySections(shown, false))).toEqual([["PERSON", ["name"]]]);
  });
});

describe("event period", () => {
  it("names the month once inside a month, twice across months, and one day alone", () => {
    expect(eventPeriod("2027-02-25", "2027-02-27")).toBe("2월 25일 (목) – 27일 (토)");
    expect(eventPeriod("2027-02-28", "2027-03-02")).toBe("2월 28일 (일) – 3월 2일 (화)");
    expect(eventPeriod("2027-02-25", "2027-02-25")).toBe("2월 25일 (목)");
    expect(eventPeriod("2027-02-25", null)).toBe("2월 25일 (목)");
    expect(eventPeriod(null, "2027-02-25")).toBeNull();
  });

  it("puts every 동의 closing the form in 확인 together (DEC-148)", () => {
    const consent = (id: string): FormField => ({ ...field(id), answerType: "YES_NO", config: { style: "CONSENT" } });
    const shown = [field("name", { systemKey: "NAME" }), field("allergy"), consent("health"), consent("privacy")];
    expect(ids(applySections(shown, false))).toEqual([
      ["PERSON", ["name", "allergy"]],
      ["CONFIRM", ["health", "privacy"]],
    ]);
  });
});
