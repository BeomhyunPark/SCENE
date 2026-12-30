import { describe, expect, it } from "vitest";
import type { FormField, ShowWhen } from "../../api/forms";
import { branches, followUpAnchor, followUpsOf } from "./followUps";

function field(fieldId: string, showWhen: ShowWhen | null = null, options: string[] = []): FormField {
  return {
    fieldId,
    kind: "CUSTOM",
    systemKey: null,
    label: fieldId,
    position: 0,
    answerType: options.length > 0 ? "SINGLE_CHOICE" : "SHORT_TEXT",
    required: false,
    description: null,
    config: { options: options.map((optionId) => ({ optionId, label: optionId, group: null, hidden: false, showWhen: null })) },
    showWhen,
    hidden: false,
    presetKey: null,
    presetActive: true,
  };
}

const role = field("role", null, ["a", "b", "c"]);
const on = (fieldId: string, ...optionIds: string[]): ShowWhen => ({ fieldId, optionIds });

describe("branches", () => {
  it("steps in follow-ups under their question, also a follow-up of a follow-up", () => {
    const placed = branches([role, field("a1", on("role", "a", "b"), ["x"]), field("x1", on("a1", "x")), field("b1", on("role", "b")), field("last")]);
    expect(placed.get("a1")).toEqual({ parentId: "role", depth: 1, answer: "a, b" });
    expect(placed.get("x1")).toEqual({ parentId: "a1", depth: 2, answer: "x" });
    expect(placed.get("b1")?.depth).toBe(1);
    expect(placed.has("last")).toBe(false);
  });

  it("leaves out a question that stands away from its question, hides, or waits for several answers", () => {
    const placed = branches([
      role,
      field("hides", { fieldId: "role", optionIds: ["a"], not: true }),
      field("away", on("role", "a")),
      role,
      field("both", { allOf: [{ fieldId: "role", optionIds: ["a"] }, { fieldId: "away", optionIds: ["b"] }] }),
    ]);
    expect(placed.size).toBe(0);
  });
});

describe("followUpAnchor", () => {
  const fields = [role, field("a1", on("role", "a"), ["x"]), field("x1", on("a1", "x")), field("c1", on("role", "c")), field("last")];

  it("goes after the follow-ups of the same and earlier options", () => {
    expect(followUpAnchor({ parentId: "role", optionId: "a" }, fields)).toBe("x1");
    expect(followUpAnchor({ parentId: "role", optionId: "b" }, fields)).toBe("x1");
    expect(followUpAnchor({ parentId: "role", optionId: "c" }, fields)).toBe("c1");
    expect(followUpAnchor({ parentId: "a1", optionId: "x" }, fields)).toBe("x1");
  });

  it("goes right after a question without follow-ups", () => {
    expect(followUpAnchor({ parentId: "role", optionId: "b" }, [role, field("last")])).toBe("role");
  });
});

it("lists what an option leads to, wherever it stands", () => {
  const away = field("away", on("role", "a"));
  const hides = field("hides", { fieldId: "role", optionIds: ["a"], not: true });
  expect(followUpsOf("role", "a", [role, field("last"), away, hides])).toEqual([away]);
});
