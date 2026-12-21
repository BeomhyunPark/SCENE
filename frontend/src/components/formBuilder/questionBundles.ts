import { eventKind, type BundleKey } from "../../api/eventKinds";
import type { EventType } from "../../api/events";
import type { FieldInput, FormField } from "../../api/forms";

/**
 * Ready-made question bundles (DEC-129, #1225). One click adds a bundle's questions through the
 * ordinary add-question call, so afterwards they are custom questions like any other. Event kinds
 * only order the list (DEC-003, `eventKinds.ts`): every bundle can be added to any event.
 *
 * Privacy follows what the app already does by label and format: phone answers use `format: PHONE`
 * (hidden without contact permission, #332), and the labels carry 보호자·연락처·알레르기·복용약·여권 so
 * the sheet AI never sees their values (SheetContext.PRIVATE_LABELS). 여권번호 is not asked.
 */
export type QuestionBundle = {
  key: BundleKey;
  name: string;
  questions: readonly FieldInput[];
};

function question(label: string, input: Omit<FieldInput, "label" | "description" | "showWhen" | "hidden">): FieldInput {
  return { label, description: null, showWhen: null, hidden: false, ...input };
}

function dropdown(labels: readonly string[]) {
  return { options: labels.map((label) => ({ label, group: null, hidden: false, showWhen: null })) };
}

const EMERGENCY_CONTACT = question("비상 연락처", {
  answerType: "SHORT_TEXT",
  required: true,
  config: { maxLength: 50, format: "PHONE", placeholder: null },
});

/**
 * Consent for a child under 14 and for health information (#1301). 개인정보 보호법 제22조의2 asks the
 * legal representative's consent for a child under 만 14세, and 제23조 asks 민감정보 such as health
 * information to be agreed separately from the rest. So these are two questions of their own, never
 * folded into the general 개인정보 consent the form already has.
 */
const consent = (label: string, description: string, required: boolean): FieldInput => ({
  ...question(label, { answerType: "YES_NO", required, config: { style: "CONSENT", yesLabel: null, noLabel: null } }),
  description,
});

const GRADES = ["미취학", "초1", "초2", "초3", "초4", "초5", "초6", "중1", "중2", "중3"];

export const QUESTION_BUNDLES: readonly QuestionBundle[] = [
  {
    key: "GUARDIAN",
    name: "보호자",
    questions: [
      question("보호자 이름", { answerType: "SHORT_TEXT", required: true, config: { format: "NONE", placeholder: null } }),
      question("보호자 관계", { answerType: "DROPDOWN", required: true, config: dropdown(["부", "모", "조부모", "기타"]) }),
      EMERGENCY_CONTACT,
      consent("보호자로서 아이의 개인정보 수집·이용에 동의해요", "아이 이름·학년·연락처는 신청 접수와 행사 운영에만 써요.", true),
    ],
  },
  {
    key: "CHILD",
    name: "아이 정보",
    questions: [
      question("학년", { answerType: "DROPDOWN", required: true, config: dropdown(GRADES) }),
      question("알레르기·복용약", { answerType: "LONG_TEXT", required: false, config: { placeholder: null } }),
      consent("건강 정보 수집·이용에 동의해요", "알레르기·복용약은 아이 안전을 챙기는 데만 써요.", false),
      question("사진 촬영·게시 동의", {
        answerType: "YES_NO",
        required: true,
        config: { style: "YES_NO", yesLabel: null, noLabel: null },
      }),
    ],
  },
  {
    key: "OVERSEAS",
    name: "해외",
    questions: [
      question("여권 영문 이름", {
        answerType: "SHORT_TEXT",
        required: true,
        config: { format: "NONE", placeholder: "예: HONG GILDONG" },
      }),
      question("여권 만료일", { answerType: "DATE", required: true, config: { includeTime: false, min: null, max: null } }),
      EMERGENCY_CONTACT,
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
export function missingQuestions(bundle: QuestionBundle, fields: readonly FormField[]): FieldInput[] {
  const titles = new Set(fields.map((field) => titleKey(field.label)));
  return bundle.questions.filter((input) => !titles.has(titleKey(input.label ?? "")));
}
