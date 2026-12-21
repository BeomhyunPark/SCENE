import { describe, expect, it } from "vitest";
import type { FormField } from "../../api/forms";
import { carryFrom, carryInto } from "./carryOver";

function field(fieldId: string, label: string, rest: Partial<FormField> = {}): FormField {
  return {
    fieldId,
    kind: "CUSTOM",
    systemKey: null,
    label,
    position: 0,
    answerType: "SHORT_TEXT",
    required: true,
    description: null,
    config: {},
    showWhen: null,
    hidden: false,
    presetKey: null,
    presetActive: null,
    ...rest,
  };
}

const relation = (prefix: string) =>
  field(`${prefix}-relation`, "보호자 관계", {
    answerType: "DROPDOWN",
    config: {
      options: ["부", "모"].map((label) => ({ optionId: `${prefix}-${label}`, label, group: null, hidden: false, showWhen: null })),
    },
  });

const first = [
  field("name", "아이 이름", { kind: "SYSTEM", systemKey: "NAME" }),
  field("phone", "보호자 전화", { kind: "SYSTEM", systemKey: "PHONE" }),
  field("guardian", "보호자 이름"),
  relation("a"),
  field("grade", "나이·학년", { answerType: "DROPDOWN", config: { options: [] } }),
  field("allergy", "알레르기·복용약", { answerType: "LONG_TEXT", required: false }),
];

describe("carry the family's answers to the next person (#1298)", () => {
  it("fills the phone and guardian answers, and nothing about the child", () => {
    const carried = carryFrom(first, {
      name: { text: "김첫째" },
      phone: { text: "010-1234-5678" },
      guardian: { text: " 김엄마 " },
      "a-relation": { optionId: "a-모" },
      allergy: { text: "땅콩" },
    });
    expect(carryInto(first, carried)).toEqual({
      phone: { text: "010-1234-5678" },
      guardian: { text: "김엄마" },
      "a-relation": { optionId: "a-모" },
    });
  });

  it("matches another form by title and option wording", () => {
    const carried = carryFrom(first, { phone: { text: "010-1234-5678" }, "a-relation": { optionId: "a-부" } });
    const other = [field("p2", "전화", { kind: "SYSTEM", systemKey: "PHONE" }), relation("b"), field("e", "비상 연락처")];
    expect(carryInto(other, carried)).toEqual({ p2: { text: "010-1234-5678" }, "b-relation": { optionId: "b-부" } });
  });

  it("keeps the old phone-only behaviour on a form without guardian questions", () => {
    const plain = [field("name", "이름", { kind: "SYSTEM", systemKey: "NAME" }), field("phone", "전화", { kind: "SYSTEM", systemKey: "PHONE" })];
    const carried = carryFrom(plain, { name: { text: "김" }, phone: { text: "010-1234-5678" } });
    expect(carried).toEqual([{ key: "#PHONE", text: "010-1234-5678" }]);
  });
});
