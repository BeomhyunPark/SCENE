import { describe, expect, it } from "vitest";
import type { FormSetup } from "../../api/forms";
import { publicForm } from "../../mocks/formStore";
import { RETREAT, RETREAT_SETUP, seedRetreat } from "../../test/summarySeed";
import type { RawAnswers } from "./answerModel";
import { screenFields } from "./screenFields";

const SETUP: FormSetup = {
  ...RETREAT_SETUP,
  attendance: { partial: true, worshipOnly: false, mode: "RANGE", noLodging: true },
  transport: { groupBus: true, worshipShuttle: false, car: true, publicTransit: true, support: false, partialByTime: true },
};

function openForm() {
  const retreat = seedRetreat(SETUP);
  const form = publicForm(RETREAT, retreat.formId);
  if (!("fields" in form)) throw new Error(form.code);
  const pick = (answers: Record<string, string>): RawAnswers =>
    Object.fromEntries(Object.entries(answers).map(([key, optionId]) => [retreat.fieldId(key), { optionId }]));
  return { fields: form.fields, pick };
}

const AFTER_DAYS = ["NO_LODGING", "TRANSPORT_IN"];

describe("what the participant is asked before the days are known (#1384)", () => {
  it("asks the vehicles and the nights only once attendance, arrival and departure are chosen", () => {
    const { fields, pick } = openForm();
    const shown = (answers: Record<string, string>) =>
      screenFields(fields, pick(answers))
        .map((field) => field.presetKey ?? "")
        .filter((key) => AFTER_DAYS.includes(key));
    expect(shown({})).toEqual([]);
    expect(shown({ ATTENDANCE: "opt_full" })).toEqual(expect.arrayContaining(AFTER_DAYS));
    expect(shown({ ATTENDANCE: "opt_partial" })).toEqual([]);
    expect(shown({ ATTENDANCE: "opt_partial", ARRIVAL_SLOT: "opt_d1_dinner" })).toEqual([]);
    expect(shown({ ATTENDANCE: "opt_partial", ARRIVAL_SLOT: "opt_d1_dinner", DEPARTURE_SLOT: "opt_d2_lunch" })).toEqual(
      expect.arrayContaining(AFTER_DAYS),
    );
    // Back home the same day: no night to skip.
    expect(shown({ ATTENDANCE: "opt_partial", ARRIVAL_SLOT: "opt_d2_breakfast", DEPARTURE_SLOT: "opt_d2_worship" })).toEqual(["TRANSPORT_IN"]);
  });

  it("does not wait for a question the operator made optional", () => {
    const { fields, pick } = openForm();
    const optional = fields.map((field) => (field.presetKey === "ATTENDANCE" ? { ...field, required: false } : field));
    expect(screenFields(optional, pick({})).map((field) => field.presetKey)).toContain("TRANSPORT_IN");
  });
});
