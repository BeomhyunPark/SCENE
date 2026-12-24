import { describe, expect, it } from "vitest";
import type { FormField } from "../../api/forms";
import { findingsFor } from "../../ai/fieldPrivacy/localRules";
import {
  baseRewording,
  bundleDone,
  bundlesFor,
  childQuestionsToNarrow,
  guardianConsentMissing,
  guardianFix,
  missingQuestions,
  questionInput,
  QUESTION_BUNDLES,
  type QuestionBundle,
} from "./questionBundles";

const byKey = (key: string) => QUESTION_BUNDLES.find((bundle) => bundle.key === key)!;

const bundleInputs = (bundle: QuestionBundle, fields: FormField[]) => missingQuestions(bundle, fields).map((input) => questionInput(input, fields));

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
    // Whose emergency contact it is and the passport gate come only with the questions they belong to.
    expect(missingQuestions(byKey("OVERSEAS"), []).map((input) => input.label)).toEqual(["비상 연락처 이름", "비상 연락처 관계", "비상 연락처", "여권이 있나요?", "여권 영문 이름", "여권 만료일"]);
    expect(missingQuestions(byKey("GUARDIAN"), [])).toHaveLength(3);
    // A form that has the old 학년 question does not get 나이·학년 next to it.
    expect(missingQuestions(byKey("CHILD"), [field("학년")]).map((input) => input.label)).toEqual(["알레르기나 복용약이 있나요?", "알레르기·복용약", "건강 정보 수집·이용에 동의해요", "사진 촬영·게시 동의"]);
  });

  it("never asks the passport number", () => {
    const labels = QUESTION_BUNDLES.flatMap((bundle) => bundle.questions.map((input) => input.label));
    expect(labels.some((label) => findingsFor(label).some((finding) => finding.category === "UNIQUE_ID"))).toBe(false);
  });

  it("asks phones in the phone format, so they stay behind contact permission", () => {
    const phones = QUESTION_BUNDLES.flatMap((bundle) => bundle.questions).filter((input) => input.label.endsWith("연락처"));
    expect(phones.length).toBeGreaterThan(0);
    for (const input of phones) expect(input.config).toMatchObject({ format: "PHONE" });
  });

  it("asks the guardian's consent and a separate health consent for children (#1301)", () => {
    const guardian = byKey("GUARDIAN").questions.find((input) => input.label === "보호자로서 아이의 개인정보 수집·이용에 동의해요");
    expect(guardian).toMatchObject({ answerType: "YES_NO", required: true, config: { style: "CONSENT" } });
    const health = byKey("CHILD").questions.find((input) => input.label === "건강 정보 수집·이용에 동의해요");
    expect(health).toMatchObject({ answerType: "YES_NO", config: { style: "CONSENT" } });
    // Only asked of a child who has an allergy or medicine, so it never blocks an application (#1384).
    expect(health).toMatchObject({ required: true, after: { title: "알레르기나 복용약이 있나요?", answer: true } });
    // Neither is part of the overseas bundle or the general consent.
    expect(byKey("OVERSEAS").questions.some((input) => input.label.includes("동의"))).toBe(false);
  });

  it("uses the bundle's grades and relations in order", () => {
    const grade = byKey("CHILD").questions[0];
    expect(grade.label).toBe("나이·학년");
    expect(grade.config?.options?.map((option) => option.label)).toEqual(
      ["4세", "5세", "6세", "7세", "초1", "초2", "초3", "초4", "초5", "초6", "중1", "중2", "중3"],
    );
    expect(byKey("GUARDIAN").questions[1].config?.options?.map((option) => option.label)).toEqual(["부", "모", "조부모", "기타"]);
  });

  it("asks the guardian's phone once, as the form's own 전화 (#1298)", () => {
    expect(byKey("GUARDIAN").questions.map((input) => input.label)).toEqual(["보호자 이름", "보호자 관계", "보호자로서 아이의 개인정보 수집·이용에 동의해요"]);
    const name = { ...field("이름"), fieldId: "name", kind: "SYSTEM" as const, systemKey: "NAME" };
    const phone = { ...field("전화"), fieldId: "phone", kind: "SYSTEM" as const, systemKey: "PHONE" };
    expect(baseRewording(byKey("GUARDIAN"), [name, phone])).toEqual({ fieldId: "phone", label: "보호자 전화" });
    expect(baseRewording(byKey("CHILD"), [name, phone])).toEqual({ fieldId: "name", label: "아이 이름" });
    // The operator's own wording stays.
    expect(baseRewording(byKey("GUARDIAN"), [{ ...phone, label: "엄마 번호" }])).toBeNull();
    expect(baseRewording(byKey("OVERSEAS"), [name, phone])).toBeNull();
    const added = [name, { ...phone, label: "보호자 전화" }, field("보호자 이름"), field("보호자 관계"), field("보호자로서 아이의 개인정보 수집·이용에 동의해요")];
    expect(bundleDone(byKey("GUARDIAN"), added)).toBe(true);
    expect(bundleDone(byKey("GUARDIAN"), [name, phone, field("보호자 이름"), field("보호자 관계"), field("보호자로서 아이의 개인정보 수집·이용에 동의해요")])).toBe(false);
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
      ["보호자로서 아이의 개인정보 수집·이용에 동의해요", onlyParticipants],
    ]);
    const child = bundleInputs(byKey("CHILD"), [role()]);
    // Health is asked of the child alone, and the rest of it only after 예 (#1384).
    expect(child.find((input) => input.label === "알레르기나 복용약이 있나요?")?.showWhen).toEqual(onlyParticipants);
    const gate = { ...field("알레르기나 복용약이 있나요?"), fieldId: "gate" };
    const opened = bundleInputs(byKey("CHILD"), [role(), gate]);
    expect(opened.find((input) => input.label === "알레르기·복용약")?.showWhen).toEqual({ fieldId: "gate", equals: true });
    expect(opened.find((input) => input.label === "건강 정보 수집·이용에 동의해요")?.showWhen).toEqual({ fieldId: "gate", equals: true });
    expect(child.find((input) => input.label === "나이·학년")?.showWhen).toEqual(onlyParticipants);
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

describe("보호자 동의 for children (#1397)", () => {
  const consent = (label: string, hidden = false): FormField => ({
    ...field(label, hidden),
    answerType: "YES_NO",
    config: { style: "CONSENT", yesLabel: null, noLabel: null },
  });
  const grades = (labels: string[]): FormField => ({
    ...field("학년"),
    answerType: "DROPDOWN",
    config: { options: labels.map((label) => ({ optionId: label, label, group: null, hidden: false, showWhen: null })) },
  });
  const guardianPhone: FormField = { ...field("보호자 연락처"), config: { format: "PHONE" } };

  it("asks for it at 캠프·성경학교 and wherever an answer is for someone under 만 14세", () => {
    expect(guardianConsentMissing("BIBLE_SCHOOL", [], false)).toBe(true);
    expect(guardianConsentMissing("CAMP", [], false)).toBe(true);
    expect(guardianConsentMissing("RETREAT", [], false)).toBe(false);
    expect(guardianConsentMissing("RETREAT", [grades(["중3", "고1", "고2"])], false)).toBe(false);
    expect(guardianConsentMissing("RETREAT", [grades(["14세", "청년"])], false)).toBe(false);
    for (const young of ["7세", "초6", "중2", "유치부"]) expect(guardianConsentMissing("OUTREACH", [grades([young])], false)).toBe(true);
  });

  it("is satisfied by a 보호자 동의 that is asked, not one hidden or the general 개인정보 동의", () => {
    expect(guardianConsentMissing("CAMP", [consent("보호자로서 아이의 개인정보 수집·이용에 동의해요")], false)).toBe(false);
    expect(guardianConsentMissing("CAMP", [consent("법정대리인 동의")], false)).toBe(false);
    expect(guardianConsentMissing("CAMP", [consent("보호자 동의", true)], false)).toBe(true);
    expect(guardianConsentMissing("CAMP", [consent("개인정보 수집·이용 동의")], false)).toBe(true);
    // A form with applications cannot take the question any more.
    expect(guardianConsentMissing("CAMP", [], true)).toBe(false);
  });

  it("keeps the applicant's own 전화 when the form already asks the 보호자's number", () => {
    expect(guardianFix([]).base).toEqual(byKey("GUARDIAN").base);
    expect(guardianFix([guardianPhone]).base).toBeUndefined();
    expect(missingQuestions(guardianFix([guardianPhone]), [field("보호자 이름"), guardianPhone]).map((input) => input.label)).toEqual([
      "보호자 관계",
      "보호자로서 아이의 개인정보 수집·이용에 동의해요",
    ]);
  });
});
