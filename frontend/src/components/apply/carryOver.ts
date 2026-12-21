import type { FormField } from "../../api/forms";
import type { RawAnswer, RawAnswers } from "./answerModel";

/**
 * What "한 명 더 신청하기" fills in for the next person (DEC-130, #1298): the family's own answers,
 * so a guardian applying for a second child does not type them again. That is the form's 전화 and
 * the guardian questions (보호자 이름·관계, 비상 연락처), whatever form they were answered on: a
 * question is matched by its title (spaces ignored), a dropdown answer by its option's wording.
 * Nothing about the person themselves goes along.
 */
export type CarriedAnswer = { key: string; text?: string; option?: string };

const PHONE_KEY = "#PHONE";

const titleKey = (label: string) => label.normalize("NFC").replace(/\s+/g, "");

function carries(field: FormField): boolean {
  if (field.kind === "SYSTEM") return field.systemKey === "PHONE";
  const title = titleKey(field.label);
  return title.startsWith("보호자") || title === "비상연락처";
}

function keyOf(field: FormField): string {
  return field.kind === "SYSTEM" ? PHONE_KEY : titleKey(field.label);
}

/** The answers to carry from the person just applied for. */
export function carryFrom(fields: readonly FormField[], raw: RawAnswers): CarriedAnswer[] {
  const carried: CarriedAnswer[] = [];
  for (const field of fields) {
    if (!carries(field)) continue;
    const answer = raw[field.fieldId];
    if (field.answerType === "DROPDOWN" || field.answerType === "SINGLE_CHOICE") {
      const option = field.config.options?.find((item) => item.optionId === answer?.optionId);
      if (option) carried.push({ key: keyOf(field), option: option.label });
      continue;
    }
    const text = answer?.text?.trim();
    if (text) carried.push({ key: keyOf(field), text });
  }
  return carried;
}

/** The carried answers as first answers on the next person's form. */
export function carryInto(fields: readonly FormField[], carried: readonly CarriedAnswer[]): RawAnswers {
  const raw: RawAnswers = {};
  for (const field of fields) {
    if (!carries(field)) continue;
    const item = carried.find((entry) => entry.key === keyOf(field));
    if (!item) continue;
    let answer: RawAnswer | null = null;
    if (item.option !== undefined) {
      const option = field.config.options?.find((entry) => !entry.hidden && entry.label === item.option);
      if (option) answer = { optionId: option.optionId };
    } else if (item.text !== undefined && field.answerType !== "DROPDOWN" && field.answerType !== "SINGLE_CHOICE") {
      answer = { text: item.text };
    }
    if (answer) raw[field.fieldId] = answer;
  }
  return raw;
}
