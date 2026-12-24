import { afterEach, describe, expect, it } from "vitest";
import type { FormField } from "../../api/forms";
import { KEEP_MS, forgetAnswers, loadAnswers, saveAnswers } from "./savedAnswers";

const field = (fieldId: string, rest: Partial<FormField> = {}) =>
  ({ fieldId, kind: "CUSTOM", systemKey: null, label: fieldId, position: 0, description: null, showWhen: null, hidden: false, required: false, answerType: "SHORT_TEXT", config: {}, ...rest }) as FormField;

describe("savedAnswers", () => {
  afterEach(() => window.localStorage.clear());

  it("brings back the answers of this form only, and nothing after the keeping time", () => {
    const fields = [field("a")];
    saveAnswers("e", "f", fields, { a: { text: "김" } }, 1000);
    expect(loadAnswers("e", "f", fields, 2000)).toEqual({ a: { text: "김" } });
    expect(loadAnswers("e", "other", fields, 2000)).toBeNull();
    expect(loadAnswers("e", "f", fields, 1000 + KEEP_MS + 1)).toBeNull();
    expect(window.localStorage.length).toBe(0);
  });

  it("leaves out consent ticks and empty forms, and forgets on request", () => {
    const fields = [field("a"), field("c", { answerType: "YES_NO", config: { style: "CONSENT" } })];
    saveAnswers("e", "f", fields, { c: { bool: true } });
    expect(window.localStorage.length).toBe(0);
    saveAnswers("e", "f", fields, { a: { text: "김" }, c: { bool: true } });
    expect(loadAnswers("e", "f", fields)).toEqual({ a: { text: "김" } });
    forgetAnswers("e", "f");
    expect(loadAnswers("e", "f", fields)).toBeNull();
  });

  it("drops a pick whose option the operator removed", () => {
    const options = [{ optionId: "o1", label: "1", group: null, hidden: false, showWhen: null }];
    const before = [field("p", { answerType: "SINGLE_CHOICE", config: { options } })];
    saveAnswers("e", "f", before, { p: { optionId: "o1" } });
    const after = [field("p", { answerType: "SINGLE_CHOICE", config: { options: [{ ...options[0], optionId: "o2" }] } })];
    expect(loadAnswers("e", "f", after)).toBeNull();
  });
});
