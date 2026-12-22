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

export type QuestionGroup = { key: QuestionGroupKey; name: string; setup: boolean; fields: FormField[] };

/**
 * The list in form order (#1330), cut where the group changes, so it reads the way a participant
 * gets the form. An operator's own question sits in the group of the question before it (the first
 * group's when it comes first); the ones after every other question are 직접 추가. A group split by
 * another group's questions shows twice.
 */
export function groupFields(fields: FormField[]): QuestionGroup[] {
  const keys = fields.map(groupOf);
  const lastFixed = keys.findLastIndex((key) => key !== "custom");
  let current: QuestionGroupKey | undefined = keys.find((key) => key !== "custom");
  const groups: QuestionGroup[] = [];
  fields.forEach((field, index) => {
    let key = keys[index];
    if (key === "custom") key = index > lastFixed || !current ? "custom" : current;
    else current = key;
    const last = groups.at(-1);
    if (last?.key === key) {
      last.fields.push(field);
      return;
    }
    const group = QUESTION_GROUPS.find((item) => item.key === key)!;
    groups.push({ ...group, fields: [field] });
  });
  return groups;
}

/**
 * Where 위로·아래로 take a question (#1330): the next question up or down the list. An operator's own
 * question goes anywhere, also into another group; a base or generated question stays in its group.
 */
export function moveTargets(groups: QuestionGroup[], field: FormField): { up?: FormField; down?: FormField } {
  const flat = groups.flatMap((group, at) => group.fields.map((item) => ({ item, at })));
  const index = flat.findIndex((entry) => entry.item.fieldId === field.fieldId);
  if (index < 0) return {};
  const own = groupOf(field) === "custom";
  const reach = (entry: { item: FormField; at: number } | undefined) =>
    entry && (own || entry.at === flat[index].at) ? entry.item : undefined;
  return { up: reach(flat[index - 1]), down: reach(flat[index + 1]) };
}
