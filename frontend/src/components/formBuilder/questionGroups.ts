import type { FormField } from "../../api/forms";

/**
 * The question list of 신청서 설정 in groups (#1253): the base questions, the questions the setup
 * makes for attendance and travel, consent, and the operator's own. The form keeps one order
 * (`position`); a group lists its questions in that order.
 */
export type QuestionGroupKey = "basic" | "attendance" | "travel" | "consent" | "custom";

export const QUESTION_GROUPS: { key: QuestionGroupKey; name: string; setup: boolean }[] = [
  { key: "basic", name: "기본 정보", setup: true },
  { key: "attendance", name: "참석·일정", setup: true },
  { key: "travel", name: "이동", setup: true },
  { key: "consent", name: "동의", setup: false },
  { key: "custom", name: "직접 추가", setup: false },
];

const BASIC = new Set(["ROLE", "GENDER", "MIDDLE_GROUP", "CELL", "NEWCOMER"]);
const ATTENDANCE = new Set([
  "ATTENDANCE",
  "ARRIVAL_AT",
  "ARRIVAL_SLOT",
  "DEPARTURE_AT",
  "DEPARTURE_SLOT",
  "LODGING",
  "NO_LODGING",
  "MEALS",
  "PARTIAL_NOTE",
]);

export function groupOf(field: FormField): QuestionGroupKey {
  if (field.kind === "SYSTEM") return "basic";
  const preset = field.presetKey;
  if (!preset) return "custom";
  if (BASIC.has(preset)) return "basic";
  if (ATTENDANCE.has(preset)) return "attendance";
  if (preset === "CONSENT") return "consent";
  // TRANSPORT_*, SHUTTLE_*, MOBILITY_*, CARPOOL_* and any later travel question.
  return "travel";
}

/** The groups that have questions, each with its questions in form order. */
export function groupFields(fields: FormField[]): { key: QuestionGroupKey; name: string; setup: boolean; fields: FormField[] }[] {
  return QUESTION_GROUPS.map((group) => ({ ...group, fields: fields.filter((field) => groupOf(field) === group.key) })).filter(
    (group) => group.fields.length > 0,
  );
}
