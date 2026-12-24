import type { FormField } from "../../api/forms";

/** A question title short enough to name what is asked, such as 이름 or 나이·학년. */
const SHORT = 10;
/** At most this many names, then 등. */
const NAMED = 5;

function isConsent(field: FormField): boolean {
  return field.answerType === "YES_NO" && field.config.style === "CONSENT";
}

export function retentionText(months: number): string {
  return months === 12 ? "행사가 끝나고 1년 뒤 삭제해요." : `행사가 끝나고 ${months}개월 뒤 삭제해요.`;
}

/**
 * What every consent on the form adds under its own purpose line (#1395): 개인정보 보호법 제15조 2항
 * asks the items, how long they are kept and that one may refuse and what follows, besides the
 * purpose. Drawn here rather than stored in the question, so forms made before say it too and a
 * shorter 보관 기간 shows at once. The general consent (preset `CONSENT`) names the form's short
 * question titles; a consent of its own (건강 정보, 보호자) names its information in its label.
 */
export function consentNotes(
  fields: readonly FormField[],
  months: number,
  /** What the page asks besides the questions, such as 생년월일 without Kakao. */
  asked: readonly string[] = [],
): ReadonlyMap<string, string> {
  const notes = new Map<string, string>();
  const short = fields
    // 구분 (참가자·교사) says who applies, not information about them.
    .filter((field) => !isConsent(field) && field.presetKey !== "ROLE")
    .map((field) => field.label.trim())
    .filter((label) => label.length > 0 && label.length <= SHORT && !/[?？]$/.test(label));
  const names = [...new Set([...short.slice(0, NAMED), ...asked])];
  const items =
    names.length > 0 ? `${names.join("·")} 등 이 신청서에 적는 답을 수집해요.` : "이 신청서에 적는 답을 수집해요.";
  for (const field of fields) {
    // 만 14세 이상 확인 (#1440) confirms an age; nothing is collected by it.
    if (!isConsent(field) || /만\s*14세\s*이상/.test(field.label)) continue;
    const refuse = field.required ? "동의하지 않으면 신청할 수 없어요." : "동의하지 않아도 신청할 수 있어요.";
    const lines = [retentionText(months), refuse];
    if (field.presetKey === "CONSENT") lines.unshift(items);
    notes.set(field.fieldId, lines.join(" "));
  }
  return notes;
}
