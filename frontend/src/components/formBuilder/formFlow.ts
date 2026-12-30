import { conditionClauses, pinnedConsents, type Condition, type FormField, type ShowWhen } from "../../api/forms";
import { branches, type Branch } from "./followUps";

/**
 * The form as a flowchart (DEC-173). It is worked out from the question order and the conditions the
 * form already has, so the list and the chart never disagree and nothing more is stored.
 */

/** Where a question goes: the answer it waits for (null for everyone) and the question it goes before (null for the end). */
export type FlowSpot = { when: Condition | null; before: string | null; title: string | null };

export type FlowCard = {
  key: string;
  /** The lane it is in. Null on the questions everyone gets. */
  lane: string | null;
  /** The answer that leads here. Null on the questions everyone gets. */
  title: string | null;
  when: Condition | null;
  rows: FormField[];
  /** 동의 questions, which stay last (DEC-148). */
  pins: FormField[];
  /** What a question dropped at each place goes before: one entry per row and one for the end. */
  before: (string | null)[];
};

export type FlowLane = {
  key: string;
  parts: FlowPart[];
  /** Picking this answer ends the form ("여기서 끝"), so nothing follows it. */
  ends: boolean;
};

/** A card of questions, and the question that splits the way after it. */
export type FlowPart = { card: FlowCard; split: { question: FormField; lanes: FlowLane[] } | null };

/** With more answers than this, the ones nothing follows share one card. */
const OWN_CARD_MAX = 4;

type Answer = { when: Condition; title: string; order: number; ends: boolean };

export function buildFlow(fields: FormField[]): FlowPart[] {
  const placed = branches(fields);
  const index = new Map(fields.map((field, at) => [field.fieldId, at]));
  const pinned = new Set(pinnedConsents(fields).map((field) => field.fieldId));
  const after = (at: number) => fields[at]?.fieldId ?? null;
  const childrenOf = (id: string) => fields.filter((field) => placed.get(field.fieldId)?.parentId === id);

  function parts(items: FormField[], lane: { key: string; title: string; when: Condition } | null, end: string | null): FlowPart[] {
    const made: FlowPart[] = [];
    let current: FormField[] = [];
    const close = (split: FlowPart["split"]) => {
      const pins = split ? [] : current.filter((field) => pinned.has(field.fieldId));
      const rows = current.filter((field) => !pins.includes(field));
      const last = split ? split.question.fieldId : (pins[0]?.fieldId ?? end);
      made.push({
        card: {
          key: `${lane?.key ?? "all"}/${made.length}`,
          lane: lane?.key ?? null,
          title: lane?.title ?? null,
          when: lane?.when ?? null,
          rows,
          pins,
          before: [...rows.map((field) => field.fieldId), last],
        },
        split,
      });
      current = [];
    };
    for (const field of items) {
      const lanes = lanesOf(field);
      if (lanes) close({ question: field, lanes });
      else current.push(field);
    }
    // After a split inside an answer an empty card would say nothing; the way goes on to what is next.
    if (current.length > 0 || made.length === 0 || lane === null) close(null);
    return made;
  }

  function lanesOf(question: FormField): FlowLane[] | null {
    const children = childrenOf(question.fieldId);
    const answers = answersOf(question, children);
    if (!answers) return null;
    let end = index.get(question.fieldId)! + 1;
    return answers.map((answer) => {
      const items = children.filter((field) => sameCondition(field.showWhen, answer.when));
      for (const field of items) end = Math.max(end, blockEnd(field.fieldId, fields, placed));
      const key = conditionKey(answer.when);
      return { key, ends: answer.ends, parts: parts(items, { key, title: answer.title, when: answer.when }, after(end)) };
    });
  }

  return parts(fields.filter((field) => !placed.has(field.fieldId)), null, null);
}

/** The ways out of a question, in the order of its answers, or null when nothing splits there. */
function answersOf(question: FormField, children: FormField[]): Answer[] | null {
  if (question.answerType === "YES_NO") {
    if (children.length === 0) return null;
    return [true, false].map((equals, order) => ({
      when: { fieldId: question.fieldId, equals },
      title: equals ? question.config.yesLabel || "예" : question.config.noLabel || "아니요",
      order,
      ends: false,
    }));
  }
  const options = question.config.options ?? [];
  if (children.length === 0 && !options.some((option) => option.end && !option.hidden)) return null;
  const order = new Map(options.map((option, at) => [option.optionId, at]));
  const answer = (optionIds: string[], title?: string): Answer => {
    const own = options.filter((option) => optionIds.includes(option.optionId));
    return {
      when: { fieldId: question.fieldId, optionIds: own.map((option) => option.optionId) },
      title: title ?? own.map((option) => option.label).join(", "),
      order: Math.min(...own.map((option) => order.get(option.optionId)!)),
      ends: own.length > 0 && own.every((option) => option.end),
    };
  };
  const answers = new Map<string, Answer>();
  const asked = new Set<string>();
  for (const child of children) {
    if (!child.showWhen || !("optionIds" in child.showWhen)) continue;
    const made = answer(child.showWhen.optionIds);
    answers.set(conditionKey(made.when), made);
    child.showWhen.optionIds.forEach((id) => asked.add(id));
  }
  const open = options.filter((option) => !option.hidden && !asked.has(option.optionId));
  const alone = options.length > OWN_CARD_MAX ? open.filter((option) => option.end) : open;
  for (const option of alone) {
    const made = answer([option.optionId]);
    answers.set(conditionKey(made.when), made);
  }
  const rest = open.filter((option) => !alone.includes(option));
  const sorted = [...answers.values()].sort((left, right) => left.order - right.order);
  return rest.length > 0 ? [...sorted, answer(rest.map((option) => option.optionId), rest.length > 1 ? "그 밖의 답" : undefined)] : sorted;
}

function conditionKey(when: Condition): string {
  return `${when.fieldId}:${"equals" in when ? String(when.equals) : [...when.optionIds].sort().join(",")}`;
}

function isPlain(when: ShowWhen | null): when is Condition {
  return when !== null && !("anyOf" in when) && !("allOf" in when) && !("not" in when && when.not);
}

function sameCondition(left: ShowWhen | null, right: Condition | null): boolean {
  if (left === null || right === null) return left === right;
  return isPlain(left) && conditionKey(left) === conditionKey(right);
}

/** The place right after a question and everything that follows from it. */
function blockEnd(fieldId: string, fields: FormField[], placed: Map<string, Branch>): number {
  const start = fields.findIndex((field) => field.fieldId === fieldId);
  const depth = placed.get(fieldId)?.depth ?? 0;
  let end = start + 1;
  while (end < fields.length && (placed.get(fields[end].fieldId)?.depth ?? 0) > depth) end += 1;
  return end;
}

/** What a drop changes: the whole order, and the condition when the question goes to another answer. */
export type FlowMove = { fieldId: string; ids: string[]; showWhen?: Condition | null; conditionFirst: boolean };

/**
 * A question dropped on a card, or null where it may not go: a basic question to an answer, a question
 * past one it waits for, or, once applications arrived, any other answer than its own. `fields` is the
 * list as shown, `all` also has the generated questions that are off.
 */
export function planMove(field: FormField, to: Pick<FlowSpot, "when" | "before">, fields: FormField[], all: FormField[], locked: boolean): FlowMove | null {
  const placed = branches(fields);
  if (pinnedConsents(all).some((item) => item.fieldId === field.fieldId)) return null;
  const start = fields.findIndex((item) => item.fieldId === field.fieldId);
  const end = blockEnd(field.fieldId, fields, placed);
  const block = fields.slice(start, end).map((item) => item.fieldId);
  if (to.when && block.includes(to.when.fieldId)) return null;

  const stays = to.when ? placed.has(field.fieldId) && sameCondition(field.showWhen, to.when) : !placed.has(field.fieldId);
  if (!stays) {
    if (locked || field.kind === "SYSTEM" || field.presetKey !== null) return null;
    // Hiding and several conditions are not one of the chart's answers, so a drop does not replace them.
    if (field.showWhen !== null && !placed.has(field.fieldId)) return null;
  }

  const before = to.before !== null && block.includes(to.before) ? (fields[end]?.fieldId ?? null) : to.before;
  const old = all.map((item) => item.fieldId);
  const ids = old.filter((id) => !block.includes(id));
  ids.splice(before === null ? ids.length : ids.indexOf(before), 0, ...block);
  const moved = new Map(all.map((item) => [item.fieldId, !stays && item.fieldId === field.fieldId ? { ...item, showWhen: to.when } : item]));
  if (!pointsBack(ids.map((id) => moved.get(id)!))) return null;
  return {
    fieldId: field.fieldId,
    ids,
    ...(stays ? {} : { showWhen: to.when }),
    // The server checks each step: the new answer's question must stand before this one already.
    conditionFirst: to.when === null || old.indexOf(to.when.fieldId) < old.indexOf(field.fieldId),
  };
}

/** Whether every condition names an earlier question, as the server checks. */
function pointsBack(fields: FormField[]): boolean {
  const seen = new Set<string>();
  return fields.every((field) => {
    const conditions = [field.showWhen, ...(field.config.options ?? []).map((option) => option.showWhen)];
    const holds = conditions.every((when) => !when || conditionClauses(when).every((clause) => seen.has(clause.fieldId)));
    seen.add(field.fieldId);
    return holds;
  });
}

/** Whether a move leaves the form as it is. */
export function isSamePlace(move: FlowMove, all: FormField[]): boolean {
  return !("showWhen" in move) && move.ids.every((id, at) => all[at]?.fieldId === id);
}

/** The list right after a move, shown while it is being saved. */
export function applyMove(move: FlowMove, all: FormField[]): FormField[] {
  const byId = new Map(all.map((field) => [field.fieldId, field]));
  return move.ids.map((id, position) => ({
    ...byId.get(id)!,
    position,
    ...(id === move.fieldId && move.showWhen !== undefined ? { showWhen: move.showWhen } : {}),
  }));
}
