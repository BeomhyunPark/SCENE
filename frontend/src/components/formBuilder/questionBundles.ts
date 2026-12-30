import { eventKind, type BundleKey } from "../../api/eventKinds";
import type { EventType } from "../../api/events";
import type { FieldInput, FormField, ShowWhen } from "../../api/forms";

/**
 * Ready-made question bundles (DEC-129, #1225). One click adds a bundle's questions through the
 * ordinary add-question call, so afterwards they are custom questions like any other. Event kinds
 * only order the list (DEC-003, `eventKinds.ts`): every bundle can be added to any event.
 *
 * Privacy follows what the app already does by label and format: phone answers use `format: PHONE`
 * (hidden without contact permission, #332), and the labels carry 보호자·연락처·알레르기·복용약·여권 so
 * the sheet AI never sees their values (SheetContext.PRIVATE_LABELS). 여권번호 is not asked.
 */
export type BundleQuestion = FieldInput & {
  /**
   * Asked only after this answer (#1384): 예 or 아니요 to the question with that title, or one of its
   * options by label, or any of several. Without that question on the form, it is asked of everyone.
   */
  after?: { title: string; answer: boolean | string | readonly string[] };
};

export type QuestionBundle = {
  key: BundleKey;
  name: string;
  questions: readonly BundleQuestion[];
  /**
   * The base question (이름·전화) this bundle says whose it is (#1298): reworded while it still has the
   * server's default title, so an operator's own wording stays.
   */
  base?: { systemKey: "NAME" | "PHONE"; from: string; to: string };
};

export function question(label: string, input: Omit<BundleQuestion, "label" | "description" | "showWhen" | "hidden">): BundleQuestion {
  return { label, description: null, showWhen: null, hidden: false, ...input };
}

export function yesNo(label: string): BundleQuestion {
  return question(label, { answerType: "YES_NO", required: true, config: { style: "YES_NO", yesLabel: null, noLabel: null } });
}

export function dropdown(labels: readonly string[]) {
  return { options: labels.map((label) => ({ label, group: null, hidden: false, showWhen: null })) };
}

export function phone(label: string): BundleQuestion {
  return question(label, { answerType: "SHORT_TEXT", required: true, config: { maxLength: 50, format: "PHONE", placeholder: null } });
}

/** Whose number it is comes with the number (#1384). */
export const EMERGENCY_CONTACT: readonly BundleQuestion[] = [
  question("비상 연락처 이름", { answerType: "SHORT_TEXT", required: true, config: { format: "NONE", placeholder: null } }),
  question("비상 연락처 관계", { answerType: "DROPDOWN", required: true, config: dropdown(["부모", "배우자", "형제자매", "기타"]) }),
  phone("비상 연락처"),
];

const HAS_ALLERGY = "알레르기나 복용약이 있나요?";
const HAS_PASSPORT = "여권이 있나요?";

/**
 * Consent for a child under 14 and for health information (#1301). 개인정보 보호법 제22조의2 asks the
 * legal representative's consent for a child under 만 14세, and 제23조 asks 민감정보 such as health
 * information to be agreed separately from the rest. So these are two questions of their own, never
 * folded into the general 개인정보 consent the form already has.
 */
const consent = (label: string, required: boolean): BundleQuestion =>
  question(label, { answerType: "YES_NO", required, config: { style: "CONSENT", yesLabel: null, noLabel: null } });

/** 유치부 by age, then school grades (#1298). */
const AGES_AND_GRADES = ["4세", "5세", "6세", "7세", "초1", "초2", "초3", "초4", "초5", "초6", "중1", "중2", "중3"];

/** Titles that ask the same thing, a former title or the base 나이·학년 question, so it is not asked twice. */
const SAME_TITLES: Readonly<Record<string, readonly string[]>> = {
  "나이·학년": ["학년", "나이"],
  // A form made before #1384 asks these without the question that opens them.
  [HAS_ALLERGY]: ["알레르기·복용약"],
  [HAS_PASSPORT]: ["여권 영문 이름", "여권 만료일"],
  "비상 연락처 이름": ["비상 연락처"],
  "비상 연락처 관계": ["비상 연락처"],
};

export const QUESTION_BUNDLES: readonly QuestionBundle[] = [
  {
    key: "GUARDIAN",
    name: "보호자",
    questions: [
      question("보호자 이름", { answerType: "SHORT_TEXT", required: true, config: { format: "NONE", placeholder: null } }),
      question("보호자 관계", { answerType: "DROPDOWN", required: true, config: dropdown(["부", "모", "조부모", "기타"]) }),
      consent("보호자로서 아이의 개인정보 수집·이용에 동의해요", true),
    ],
    // The guardian's phone is the form's own 전화: asked once, not again as 비상 연락처.
    base: { systemKey: "PHONE", from: "전화", to: "보호자 전화" },
  },
  {
    key: "CHILD",
    name: "아이 정보",
    questions: [
      question("나이·학년", { answerType: "DROPDOWN", required: true, config: dropdown(AGES_AND_GRADES) }),
      // Health is asked, and agreed to, only of a child who has something to tell (#1384).
      yesNo(HAS_ALLERGY),
      { ...question("알레르기·복용약", { answerType: "LONG_TEXT", required: true, config: { placeholder: null } }), after: { title: HAS_ALLERGY, answer: true } },
      { ...consent("건강 정보 수집·이용에 동의해요", true), after: { title: HAS_ALLERGY, answer: true } },
      yesNo("사진 촬영·게시 동의"),
    ],
    base: { systemKey: "NAME", from: "이름", to: "아이 이름" },
  },
  {
    key: "OVERSEAS",
    name: "해외",
    questions: [
      ...EMERGENCY_CONTACT,
      // A passport can still be on its way when someone applies (#1384).
      yesNo(HAS_PASSPORT),
      {
        ...question("여권 영문 이름", { answerType: "SHORT_TEXT", required: true, config: { format: "NONE", placeholder: "예: HONG GILDONG" } }),
        after: { title: HAS_PASSPORT, answer: true },
      },
      {
        ...question("여권 만료일", { answerType: "DATE", required: true, config: { includeTime: false, min: null, max: null } }),
        after: { title: HAS_PASSPORT, answer: true },
      },
    ],
  },
];

/** Bundles that fit the event type first, then the rest, each group in the fixed order. */
export function bundlesFor(eventType: EventType | null): { fitting: QuestionBundle[]; others: QuestionBundle[] } {
  const keys = eventKind(eventType).bundles;
  const fitting = QUESTION_BUNDLES.filter((bundle) => keys.includes(bundle.key));
  return { fitting, others: QUESTION_BUNDLES.filter((bundle) => !fitting.includes(bundle)) };
}

const titleKey = (label: string) => label.normalize("NFC").replace(/\s+/g, "");

/**
 * The bundle's questions the form does not have yet. A question counts as there when any question,
 * hidden or turned off included, has the same title (spaces ignored).
 */
export function missingQuestions(bundle: QuestionBundle, fields: readonly FormField[]): BundleQuestion[] {
  const titles = new Set(fields.map((field) => titleKey(field.label)));
  return bundle.questions.filter((input) => {
    const label = input.label ?? "";
    return ![label, ...(SAME_TITLES[label] ?? [])].some((title) => titles.has(titleKey(title)));
  });
}

/** The base question to reword when the bundle is added, if it still has the default title (#1298). */
export function baseRewording(bundle: QuestionBundle, fields: readonly FormField[]): { fieldId: string; label: string } | null {
  const base = bundle.base;
  if (!base) return null;
  const field = fields.find((item) => item.kind === "SYSTEM" && item.systemKey === base.systemKey);
  return field && titleKey(field.label) === titleKey(base.from) ? { fieldId: field.fieldId, label: base.to } : null;
}

/** Nothing left to add: every question is there and the base question is already worded. */
export function bundleDone(bundle: QuestionBundle, fields: readonly FormField[]): boolean {
  return missingQuestions(bundle, fields).length === 0 && baseRewording(bundle, fields) === null;
}

/** The ROLE option a 참가자 picks (#1303). The server keeps the id when the operator rewords it. */
export const ROLE_PARTICIPANT = "opt_participant";

/** Health titles a form made before #1384 asks of a 교사 too: it goes on doing so. */
const HEALTH = new Set(["알레르기·복용약", "건강 정보 수집·이용에 동의해요"].map(titleKey));

/** 보호자 and 아이 정보 questions are about the child: a 교사·스태프 is not asked them (#1303). */
const FOR_PARTICIPANTS = new Set(
  QUESTION_BUNDLES.filter((bundle) => bundle.key === "GUARDIAN" || bundle.key === "CHILD")
    .flatMap((bundle) => bundle.questions.map((input) => titleKey(input.label ?? ""))),
);

export function forParticipants(label: string): boolean {
  return FOR_PARTICIPANTS.has(titleKey(label));
}

/** "참가자만" on the form's 구분 question, or null while the form does not ask 구분. */
export function participantsOnly(fields: readonly FormField[]): ShowWhen | null {
  const role = fields.find((field) => field.presetKey === "ROLE" && field.presetActive === true && !field.hidden);
  return role ? { fieldId: role.fieldId, optionIds: [ROLE_PARTICIPANT] } : null;
}

/**
 * One question as added to this form: after the answer that opens it, or, when it is about the child,
 * asked of 참가자 only while the form asks 구분. The opening question carries that condition itself.
 */
export function questionInput({ after, ...input }: BundleQuestion, fields: readonly FormField[], children = forParticipants(input.label ?? "")): FieldInput {
  const opener = after && fields.find((field) => titleKey(field.label) === titleKey(after.title) && !field.hidden);
  if (opener) {
    const answers = typeof after.answer === "object" ? after.answer : [after.answer];
    // An imported form names 예 and 아니요 by their words (DEC-175).
    const yes = typeof answers[0] === "boolean" ? answers[0] : opener.answerType === "YES_NO" ? answers[0] === "예" : null;
    if (yes !== null) return { ...input, showWhen: { fieldId: opener.fieldId, equals: yes } };
    const optionIds = (opener.config.options ?? []).filter((item) => answers.includes(item.label)).map((item) => item.optionId);
    if (optionIds.length > 0) return { ...input, showWhen: { fieldId: opener.fieldId, optionIds } };
  }
  const when = children ? participantsOnly(fields) : null;
  return when ? { ...input, showWhen: when } : input;
}

/** Questions about the child that 구분, just turned on, should hide from 교사·스태프. */
export function childQuestionsToNarrow(fields: readonly FormField[]): FormField[] {
  if (!participantsOnly(fields)) return [];
  return fields.filter((field) => field.presetKey === null && field.showWhen === null && forParticipants(field.label) && !HEALTH.has(titleKey(field.label)));
}

/** An answer option for someone under 만 14세: a 유치부 age below 14, 초등, or 중1·중2. */
function underFourteen(label: string): boolean {
  const text = label.normalize("NFC").replace(/\s+/g, "");
  const age = /^(\d{1,2})세/.exec(text);
  if (age) return Number(age[1]) < 14;
  return /^(유치|영아|유아|초등?\d|중[12](?!\d))/.test(text);
}

const asked = (field: FormField) => !field.hidden && field.presetActive !== false;

/**
 * Children may apply (#1397): the kind starts with the 보호자 bundle (캠프·성경학교), or a question offers
 * an answer for someone under 만 14세.
 */
export function mayHaveChildren(eventType: EventType | null, fields: readonly FormField[]): boolean {
  if (eventKind(eventType).startBundles.includes("GUARDIAN")) return true;
  return fields.some((field) => asked(field) && (field.config.options ?? []).some((option) => !option.hidden && underFourteen(option.label)));
}

/**
 * A 동의 체크 question the 보호자 agrees to (개인정보 보호법 제22조의2), or one where the applicant confirms
 * being 만 14세 이상 and so agrees for themselves (학생이 직접 신청하는 캠프, #1440).
 */
export function asksGuardianConsent(fields: readonly FormField[]): boolean {
  return fields.some(
    (field) =>
      asked(field) &&
      field.answerType === "YES_NO" &&
      field.config.style === "CONSENT" &&
      /보호자|법정대리인|만\s*14세\s*이상/.test(field.label),
  );
}

/**
 * The form would take children's applications without their 보호자's consent (#1397). A form with
 * applications cannot take new questions, so it is not asked about.
 */
export function guardianConsentMissing(eventType: EventType | null, fields: readonly FormField[], locked: boolean): boolean {
  return !locked && mayHaveChildren(eventType, fields) && !asksGuardianConsent(fields);
}

/**
 * The 보호자 bundle as added to fill that gap. A form that already asks a 보호자's number keeps its 전화
 * as the applicant's own, so it is not reworded.
 */
export function guardianFix(fields: readonly FormField[]): QuestionBundle {
  const bundle = QUESTION_BUNDLES.find((item) => item.key === "GUARDIAN")!;
  const hasGuardianPhone = fields.some((field) => asked(field) && field.kind === "CUSTOM" && field.config.format === "PHONE" && field.label.includes("보호자"));
  return hasGuardianPhone ? { ...bundle, base: undefined } : bundle;
}
