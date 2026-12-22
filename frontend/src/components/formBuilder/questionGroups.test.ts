import { describe, expect, it } from "vitest";
import type { FormField } from "../../api/forms";
import { groupFields, moveTargets } from "./questionGroups";

function field(label: string, kind: "SYSTEM" | "CUSTOM" = "CUSTOM", presetKey: string | null = null): FormField {
  return {
    fieldId: label,
    kind,
    systemKey: kind === "SYSTEM" ? label : null,
    label,
    position: 0,
    answerType: "SHORT_TEXT",
    required: false,
    description: null,
    config: {},
    showWhen: null,
    hidden: false,
    presetKey,
    presetActive: presetKey ? true : null,
  };
}

const shape = (fields: FormField[]) => groupFields(fields).map((group) => `${group.name}: ${group.fields.map((item) => item.label).join(", ")}`);

describe("question groups (#1330)", () => {
  const name = field("아이 이름", "SYSTEM");
  const phone = field("보호자 전화", "SYSTEM");
  const age = field("나이", "SYSTEM");
  const guardian = field("보호자 이름");
  const relation = field("보호자 관계");
  const consent = field("동의", "CUSTOM", "CONSENT");

  it("lists own questions after every other one as 직접 추가", () => {
    expect(shape([name, phone, age, guardian, relation])).toEqual(["기본 정보: 아이 이름, 보호자 전화, 나이", "직접 추가: 보호자 이름, 보호자 관계"]);
  });

  it("puts an own question moved up into the group above, in form order", () => {
    expect(shape([name, guardian, phone, age, relation])).toEqual(["기본 정보: 아이 이름, 보호자 이름, 보호자 전화, 나이", "직접 추가: 보호자 관계"]);
    expect(shape([guardian, name, phone, age, consent, relation])).toEqual([
      "기본 정보: 보호자 이름, 아이 이름, 보호자 전화, 나이",
      "동의: 동의",
      "직접 추가: 보호자 관계",
    ]);
  });

  it("moves an own question across groups and a base question only within its group", () => {
    const groups = groupFields([name, phone, age, guardian, relation]);
    expect(moveTargets(groups, guardian).up).toBe(age);
    expect(moveTargets(groups, age).down).toBeUndefined();
    expect(moveTargets(groups, age).up).toBe(phone);
    expect(moveTargets(groups, name).up).toBeUndefined();
    expect(moveTargets(groups, relation).down).toBeUndefined();

    const mixed = groupFields([name, phone, age, guardian, consent, relation]);
    // 보호자 이름 now sits under 기본 정보, so 나이 can pass it but not 동의.
    expect(moveTargets(mixed, age).down).toBe(guardian);
    expect(moveTargets(mixed, guardian).down).toBe(consent);
    expect(moveTargets(mixed, consent).up).toBeUndefined();
    expect(moveTargets(mixed, consent).down).toBeUndefined();
  });
});
