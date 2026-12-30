import { describe, expect, it } from "vitest";
import type { FormField, ShowWhen } from "../../api/forms";
import { applyMove, buildFlow, isSamePlace, planMove, type FlowPart } from "./formFlow";
import { layoutFlow } from "./flowLayout";

function field(fieldId: string, showWhen: ShowWhen | null = null, options: string[] = [], more: Partial<FormField> = {}): FormField {
  return {
    fieldId,
    kind: "CUSTOM",
    systemKey: null,
    label: fieldId,
    position: 0,
    answerType: options.length > 0 ? "SINGLE_CHOICE" : "SHORT_TEXT",
    required: false,
    description: null,
    config: { options: options.map((optionId) => ({ optionId, label: optionId, group: null, hidden: false, showWhen: null })) },
    showWhen,
    hidden: false,
    presetKey: null,
    presetActive: null,
    ...more,
  };
}

const on = (fieldId: string, ...optionIds: string[]) => ({ fieldId, optionIds });
const name = field("name", null, [], { kind: "SYSTEM", systemKey: "NAME" });
const role = field("role", null, ["a", "b", "c"]);
const consent = field("consent", null, [], { answerType: "YES_NO", config: { style: "CONSENT" }, presetKey: "CONSENT", presetActive: true });
const form = [name, role, field("a1", on("role", "a")), field("a2", on("role", "a")), field("b1", on("role", "b")), field("pray"), consent];

/** The chart in words: "everyone[name] role(a[a1 a2] b[b1]) everyone[…]". */
function words(parts: FlowPart[]): string {
  return parts
    .map(({ card, split }) => {
      const own = `${card.title ?? "all"}[${[...card.rows, ...card.pins].map((item) => item.fieldId).join(" ")}]`;
      return split ? `${own} ${split.question.fieldId}(${split.lanes.map((lane) => words(lane.parts) + (lane.ends ? "!" : "")).join(" | ")})` : own;
    })
    .join(" ");
}

function move(id: string, to: { when: ShowWhen | null; before: string | null }, fields = form, locked = false) {
  const plan = planMove(fields.find((item) => item.fieldId === id)!, to as Parameters<typeof planMove>[1], fields, fields, locked);
  return plan && applyMove(plan, fields);
}

describe("buildFlow", () => {
  it("splits at a question with follow-ups and comes back together", () => {
    const flow = buildFlow(form);
    expect(words(flow)).toBe("all[name] role(a[a1 a2] | b[b1] | c[]) all[pray consent]");
    expect(flow[0].card.before).toEqual(["name", "role"]);
    expect(flow[0].split!.lanes.map((lane) => lane.parts[0].card.before)).toEqual([["a1", "a2", "b1"], ["b1", "pray"], ["pray"]]);
    // New questions go before the consent, which stays last.
    expect(flow[1].card.before).toEqual(["pray", "consent"]);
  });

  it("stays one card without follow-ups, and splits inside an answer too", () => {
    expect(words(buildFlow([name, role, consent]))).toBe("all[name role consent]");
    const deep = [role, field("a1", on("role", "a"), ["x", "y"]), field("x1", on("a1", "x")), field("b1", on("role", "b")), field("last")];
    expect(words(buildFlow(deep))).toBe("all[] role(a[] a1(x[x1] | y[]) | b[b1] | c[]) all[last]");
  });

  it("gives several answers one card, and puts many unanswered ones together", () => {
    const many = field("many", null, ["1", "2", "3", "4", "5", "6"]);
    const flow = buildFlow([many, field("q", on("many", "2", "3"))]);
    expect(words(flow)).toBe("all[] many(2, 3[q] | 그 밖의 답[]) all[]");
    expect(flow[0].split!.lanes[1].parts[0].card.when).toEqual(on("many", "1", "4", "5", "6"));
  });

  it("reads yes/no answers and an answer that ends the form", () => {
    const ask = field("ask", null, [], { answerType: "YES_NO", config: { yesLabel: "네", noLabel: null } });
    expect(words(buildFlow([ask, field("y", { fieldId: "ask", equals: true })]))).toBe("all[] ask(네[y] | 아니요[]) all[]");
    const ends = field("ends", null, ["go", "stop"]);
    ends.config.options![1].end = true;
    const flow = buildFlow([ends, field("more")]);
    expect(words(flow)).toBe("all[] ends(go[] | stop[]!) all[more]");
    // Nothing leaves the answer that ends the form.
    expect(layoutFlow(flow, 1126, new Set(), true).lines.filter((line) => line.lane === "ends:stop" && line.d.includes("H"))).toHaveLength(1);
  });
});

describe("planMove", () => {
  it("changes the order within a card and leaves the condition", () => {
    const after = move("a1", { when: on("role", "a"), before: "b1" })!;
    expect(after.map((item) => item.fieldId)).toEqual(["name", "role", "a2", "a1", "b1", "pray", "consent"]);
    expect(after[3].showWhen).toEqual(on("role", "a"));
    const same = planMove(form[2], { when: on("role", "a"), before: "a2" }, form, form, false)!;
    expect(isSamePlace(same, form)).toBe(true);
  });

  it("takes the condition of the answer it is dropped on, and drops it among the shared ones", () => {
    expect(words(buildFlow(move("a2", { when: on("role", "c"), before: "pray" })!))).toBe("all[name] role(a[a1] | b[b1] | c[a2]) all[pray consent]");
    expect(words(buildFlow(move("b1", { when: null, before: "role" })!))).toBe("all[name b1] role(a[a1 a2] | b[] | c[]) all[pray consent]");
    expect(words(buildFlow(move("pray", { when: on("role", "a"), before: "a2" })!))).toBe("all[name] role(a[a1 pray a2] | b[b1] | c[]) all[consent]");
  });

  it("moves a question with everything that follows from it", () => {
    expect(move("role", { when: null, before: "name" })!.map((item) => item.fieldId)).toEqual(["role", "a1", "a2", "b1", "name", "pray", "consent"]);
    expect(move("role", { when: on("role", "a"), before: "a1" })).toBeNull();
  });

  it("orders the two saves so that the server accepts each", () => {
    const early = [field("first"), ...form.slice(1)];
    expect(planMove(early[0], { when: on("role", "a"), before: "a1" }, early, early, false)!.conditionFirst).toBe(false);
    expect(planMove(form[5], { when: on("role", "a"), before: "a1" }, form, form, false)!.conditionFirst).toBe(true);
  });

  it("keeps basic questions shared, consents last, and conditions pointing back", () => {
    expect(move("name", { when: on("role", "a"), before: "a1" })).toBeNull();
    expect(move("name", { when: null, before: "pray" })).not.toBeNull();
    expect(move("consent", { when: null, before: "name" })).toBeNull();
    const hides = [role, field("mid"), field("hides", { ...on("role", "a"), not: true })];
    expect(move("hides", { when: null, before: "mid" }, hides)).not.toBeNull();
    expect(move("hides", { when: null, before: "role" }, hides)).toBeNull();
    expect(move("hides", { when: on("role", "b"), before: "mid" }, hides)).toBeNull();
  });

  it("changes only the order once applications arrived", () => {
    expect(move("a1", { when: on("role", "b"), before: "b1" }, form, true)).toBeNull();
    expect(move("a1", { when: null, before: "pray" }, form, true)).toBeNull();
    expect(move("a1", { when: on("role", "a"), before: "b1" }, form, true)).not.toBeNull();
  });
});

describe("layoutFlow", () => {
  it("fits the page when it can, scrolls when it cannot, and folds a card to its title", () => {
    const flow = buildFlow(form);
    const wide = layoutFlow(flow, 1126, new Set(), true);
    expect(wide.width).toBeLessThanOrEqual(1126);
    expect(layoutFlow(flow, 500, new Set(), true).width).toBeGreaterThan(500);
    const key = flow[0].split!.lanes[0].parts[0].card.key;
    const box = (folded: Set<string>) => layoutFlow(flow, 1126, folded, true).cards.find((item) => item.card.key === key)!;
    expect(box(new Set([key])).h).toBeLessThan(box(new Set()).h);
  });
});
