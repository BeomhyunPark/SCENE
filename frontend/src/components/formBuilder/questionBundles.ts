import type { EventType } from "../../api/events";
import type { FieldInput, FormField } from "../../api/forms";

/**
 * Ready-made question bundles (DEC-129, #1225). One click adds a bundle's questions through the
 * ordinary add-question call, so afterwards they are custom questions like any other. Event types
 * only order the list (DEC-003): every bundle can be added to any event.
 *
 * Privacy follows what the app already does by label and format: phone answers use `format: PHONE`
 * (hidden without contact permission, #332), and the labels carry 보호자·연락처·알레르기·복용약·여권 so
 * the sheet AI never sees their values (SheetContext.PRIVATE_LABELS). 여권번호 is not asked.
 */
export type QuestionBundle = {
  key: "GUARDIAN" | "CHILD" | "OVERSEAS";
  name: string;
  fits: readonly EventType[];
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

const GRADES = ["미취학", "초1", "초2", "초3", "초4", "초5", "초6", "중1", "중2", "중3"];

export const QUESTION_BUNDLES: readonly QuestionBundle[] = [
  {
    key: "GUARDIAN",
    name: "보호자",
    fits: ["BIBLE_SCHOOL", "CAMP"],
    questions: [
      question("보호자 이름", { answerType: "SHORT_TEXT", required: true, config: { format: "NONE", placeholder: null } }),
      question("보호자 관계", { answerType: "DROPDOWN", required: true, config: dropdown(["부", "모", "조부모", "기타"]) }),
      EMERGENCY_CONTACT,
    ],
  },
  {
    key: "CHILD",
    name: "아이 정보",
    fits: ["BIBLE_SCHOOL", "CAMP"],
    questions: [
      question("학년", { answerType: "DROPDOWN", required: true, config: dropdown(GRADES) }),
      question("알레르기·복용약", { answerType: "LONG_TEXT", required: false, config: { placeholder: null } }),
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
    fits: ["VISION_TRIP", "SHORT_TERM_MISSION"],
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
  const fitting = QUESTION_BUNDLES.filter((bundle) => eventType !== null && bundle.fits.includes(eventType));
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
