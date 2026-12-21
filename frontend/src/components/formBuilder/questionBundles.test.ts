import { describe, expect, it } from "vitest";
import type { FormField } from "../../api/forms";
import { findingsFor } from "../../ai/fieldPrivacy/localRules";
import { bundleInputs, bundlesFor, childQuestionsToNarrow, missingQuestions, QUESTION_BUNDLES } from "./questionBundles";

const byKey = (key: string) => QUESTION_BUNDLES.find((bundle) => bundle.key === key)!;

function field(label: string, hidden = false): FormField {
  return {
    fieldId: label,
    kind: "CUSTOM",
    systemKey: null,
    label,
    position: 0,
    answerType: "SHORT_TEXT",
    required: false,
    description: null,
    config: {},
    showWhen: null,
    hidden,
    presetKey: null,
    presetActive: null,
  };
}

describe("question bundles (DEC-129)", () => {
  it("puts the bundles that fit the event type first", () => {
    expect(bundlesFor("BIBLE_SCHOOL").fitting.map((bundle) => bundle.name)).toEqual(["보호자", "아이 정보"]);
    expect(bundlesFor("CAMP").others.map((bundle) => bundle.name)).toEqual(["해외"]);
    expect(bundlesFor("VISION_TRIP").fitting.map((bundle) => bundle.name)).toEqual(["해외"]);
    expect(bundlesFor("SHORT_TERM_MISSION").others.map((bundle) => bundle.name)).toEqual(["보호자", "아이 정보"]);
    expect(bundlesFor("RETREAT").fitting).toEqual([]);
    expect(bundlesFor(null).others).toHaveLength(3);
  });

  it("skips questions whose title is already on the form, hidden ones included", () => {
    const missing = missingQuestions(byKey("OVERSEAS"), [field("비상연락처", true), field("여권 영문 이름")]);
    expect(missing.map((input) => input.label)).toEqual(["여권 만료일"]);
    expect(missingQuestions(byKey("GUARDIAN"), [])).toHaveLength(3);
  });

  it("never asks the passport number", () => {
    const labels = QUESTION_BUNDLES.flatMap((bundle) => bundle.questions.map((input) => input.label));
    expect(labels.some((label) => findingsFor(label).some((finding) => finding.category === "UNIQUE_ID"))).toBe(false);
  });

  it("asks phones in the phone format, so they stay behind contact permission", () => {
    const phones = QUESTION_BUNDLES.flatMap((bundle) => bundle.questions).filter((input) => input.label.includes("연락처"));
    expect(phones.length).toBeGreaterThan(0);
    for (const input of phones) expect(input.config).toMatchObject({ format: "PHONE" });
  });

  it("uses the bundle's grades and relations in order", () => {
    const grade = byKey("CHILD").questions[0];
    expect(grade.config?.options?.map((option) => option.label)).toEqual(["미취학", "초1", "초2", "초3", "초4", "초5", "초6", "중1", "중2", "중3"]);
    expect(byKey("GUARDIAN").questions[1].config?.options?.map((option) => option.label)).toEqual(["부", "모", "조부모", "기타"]);
  });
});

describe("question bundles with 구분 (#1303)", () => {
  const role = (active = true): FormField => ({ ...field("구분", !active), fieldId: "role", presetKey: "ROLE", presetActive: active });
  const onlyParticipants = { fieldId: "role", optionIds: ["opt_participant"] };

  it("asks the questions about the child of 참가자 only while the form asks 구분", () => {
    const guardian = bundleInputs(byKey("GUARDIAN"), [role()]);
    expect(guardian.map((input) => [input.label, input.showWhen])).toEqual([
      ["보호자 이름", onlyParticipants],
      ["보호자 관계", onlyParticipants],
      ["비상 연락처", null],
    ]);
    const child = bundleInputs(byKey("CHILD"), [role()]);
    expect(child.find((input) => input.label === "알레르기·복용약")?.showWhen).toBeNull();
    expect(child.find((input) => input.label === "학년")?.showWhen).toEqual(onlyParticipants);
    expect(bundleInputs(byKey("OVERSEAS"), [role()]).every((input) => input.showWhen === null)).toBe(true);
    // Without 구분, or with it turned off, everyone is asked as before.
    expect(bundleInputs(byKey("GUARDIAN"), []).every((input) => input.showWhen === null)).toBe(true);
    expect(bundleInputs(byKey("GUARDIAN"), [role(false)]).every((input) => input.showWhen === null)).toBe(true);
  });

  it("narrows the questions about the child already on the form once 구분 is on", () => {
    const fields = [role(), field("보호자 이름"), field("비상 연락처"), field("사진 촬영·게시 동의"), field("간식")];
    expect(childQuestionsToNarrow(fields).map((item) => item.label)).toEqual(["보호자 이름", "사진 촬영·게시 동의"]);
    expect(childQuestionsToNarrow(fields.slice(1))).toEqual([]);
  });
});
