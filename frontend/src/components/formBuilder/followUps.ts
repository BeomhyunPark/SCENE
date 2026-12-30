import { conditionClauses, type FormField } from "../../api/forms";

/** Where a new follow-up question goes: under this option of this question. */
export type FollowUpSpot = { parentId: string; optionId: string };

/** How a follow-up question sits in the list: its depth, its parent, and the answer that brings it. */
export type Branch = { parentId: string; depth: number; answer: string };

/** The one answer a question waits for. Hiding conditions and several conditions at once have none. */
function answerOf(field: FormField, fields: FormField[]): { parentId: string; answer: string } | null {
  const when = field.showWhen;
  if (!when || "anyOf" in when || "allOf" in when) return null;
  const parent = fields.find((item) => item.fieldId === when.fieldId);
  if (!parent) return null;
  if ("equals" in when) {
    const answer = when.equals ? parent.config.yesLabel || "예" : parent.config.noLabel || "아니요";
    return { parentId: parent.fieldId, answer };
  }
  if (when.not) return null;
  const labels = (parent.config.options ?? []).filter((option) => when.optionIds.includes(option.optionId)).map((option) => option.label);
  return labels.length > 0 ? { parentId: parent.fieldId, answer: labels.join(", ") } : null;
}

/**
 * The follow-up questions that stand right under the question they follow, so the list can indent
 * them. One moved away from its question is left out: indenting it would point at the wrong one.
 */
export function branches(fields: FormField[]): Map<string, Branch> {
  const found = new Map<string, Branch>();
  let chain: string[] = [];
  for (const field of fields) {
    const waits = answerOf(field, fields);
    const at = waits ? chain.indexOf(waits.parentId) : -1;
    if (waits && at >= 0) {
      found.set(field.fieldId, { ...waits, depth: at + 1 });
      chain = [...chain.slice(0, at + 1), field.fieldId];
    } else {
      chain = [field.fieldId];
    }
  }
  return found;
}

/** Questions that show because this option is picked, in list order. */
export function followUpsOf(parentId: string, optionId: string, fields: FormField[]): FormField[] {
  return fields.filter(
    (field) =>
      field.showWhen &&
      conditionClauses(field.showWhen).some(
        (clause) => clause.fieldId === parentId && "optionIds" in clause && !clause.not && clause.optionIds.includes(optionId),
      ),
  );
}

/**
 * The question a new follow-up goes right after: the last one already under this option or an option
 * before it, or the question itself. Follow-ups then read in the order of the options.
 */
export function followUpAnchor({ parentId, optionId }: FollowUpSpot, fields: FormField[]): string {
  const parent = fields.find((field) => field.fieldId === parentId);
  const order = (parent?.config.options ?? []).map((option) => option.optionId);
  const target = order.indexOf(optionId);
  const placed = branches(fields);
  const parentDepth = placed.get(parentId)?.depth ?? 0;
  let anchor = parentId;
  for (const field of fields.slice(fields.findIndex((item) => item.fieldId === parentId) + 1)) {
    const branch = placed.get(field.fieldId);
    if (!branch || branch.depth <= parentDepth) break;
    const when = field.showWhen;
    if (branch.parentId === parentId && when && "optionIds" in when) {
      if (Math.min(...when.optionIds.map((id) => order.indexOf(id)).filter((index) => index >= 0)) > target) break;
    }
    anchor = field.fieldId;
  }
  return anchor;
}
