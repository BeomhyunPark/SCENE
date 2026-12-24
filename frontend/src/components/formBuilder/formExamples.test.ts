import { describe, expect, it } from "vitest";
import { createEvent, getEvent, type EventDetail, type EventType } from "../../api/events";
import { eventKind } from "../../api/eventKinds";
import { createForm, getForm, type FormField } from "../../api/forms";
import { login } from "../../api/session";
import { localSpace, localUsers } from "../../mocks/fixtures/seed";
import { screenFields } from "../apply/screenFields";
import { prune, toAnswerItems, visibleOptions, type RawAnswer, type RawAnswers } from "../apply/answerModel";
import { generatePreset } from "./formPreset";
import { presetWording } from "./presetWording";
import { applyExample, exampleFields, exampleSetup, examplesFor, type ExampleEvent } from "./formExamples";

const event = (eventType: EventType | null, days: number): ExampleEvent => ({
  eventType,
  startDate: "2027-02-25",
  endDate: `2027-02-${24 + days}`,
  dates: null,
  features: [],
  words: eventKind(eventType).words,
});

/** Every answer worth telling apart: each choice, both sides of 예/아니요, none or one or all of a list. */
function answersOf(field: FormField, fields: FormField[], raw: RawAnswers): RawAnswer[] {
  const ids = visibleOptions(field, fields, raw).map((option) => option.optionId);
  switch (field.answerType) {
    case "YES_NO":
      return field.config.style === "CONSENT" ? [{ bool: true }] : [{ bool: true }, { bool: false }];
    case "SINGLE_CHOICE":
    case "DROPDOWN":
      return ids.map((optionId) => ({ optionId }));
    case "MULTI_CHOICE":
      return [...(field.required ? [] : [{}]), ...ids.map((id) => ({ optionIds: [id] })), { optionIds: ids }];
    case "NUMBER":
      return [{ number: "2" }];
    case "DATE":
      return [{ date: "2030-01-01" }];
    default:
      return [{ text: "답" }];
  }
}

/** Nothing later depends on these, so one answer stands for all of them. */
function matters(field: FormField, fields: FormField[]): boolean {
  if (field.presetKey === "DEPARTURE_SLOT" || field.presetKey === "ARRIVAL_SLOT" || field.presetKey?.startsWith("TRANSPORT")) return true;
  return JSON.stringify(fields.filter((item) => item !== field)).includes(`"fieldId":"${field.fieldId}",`);
}

/** Answers the form from the top in every way and hands each finished form to `check`. */
function walk(fields: FormField[], check: (raw: RawAnswers, shown: FormField[]) => void): number {
  let count = 0;
  const go = (raw: RawAnswers) => {
    const shown = screenFields(fields, raw);
    const next = shown.find((field) => raw[field.fieldId] === undefined);
    if (!next) {
      count += 1;
      check(raw, shown);
      return;
    }
    let answers = answersOf(next, fields, raw);
    expect(answers.length, `${next.label}: 고를 보기가 없음`).toBeGreaterThan(0);
    if (!matters(next, fields)) answers = answers.slice(-1);
    for (const answer of answers) {
      const after = { ...raw, [next.fieldId]: answer };
      // Leaving before arriving is refused on the screen.
      if (next.presetKey === "DEPARTURE_SLOT" && slotAt(fields, after, "DEPARTURE_SLOT") < slotAt(fields, after, "ARRIVAL_SLOT")) continue;
      go(prune(fields, after));
    }
  };
  go({});
  return count;
}

const byKey = (fields: FormField[], key: string) => fields.find((field) => field.presetKey === key || field.systemKey === key);

function slotAt(fields: FormField[], raw: RawAnswers, key: string): number {
  const field = byKey(fields, key);
  return field ? (field.config.options ?? []).findIndex((option) => option.optionId === raw[field.fieldId]?.optionId) : -1;
}

/** What must hold however the form is answered (#1384). */
function sound(fields: FormField[], raw: RawAnswers, shown: FormField[]) {
  const labels = shown.map((field) => field.label);
  const pick = (key: string) => {
    const field = byKey(shown, key);
    return field ? raw[field.fieldId]?.optionId : undefined;
  };
  const offered = (key: string) => {
    const field = byKey(shown, key);
    return field ? visibleOptions(field, fields, raw).map((option) => option.optionId) : [];
  };
  expect(new Set(labels).size, `같은 질문: ${labels.join(" / ")}`).toBe(labels.length);
  for (const field of shown) {
    if (field.required && (field.answerType === "SINGLE_CHOICE" || field.answerType === "DROPDOWN")) {
      expect(visibleOptions(field, fields, raw).length, `${field.label}: 보기가 하나뿐`).toBeGreaterThan(1);
    }
  }

  const partial = pick("ATTENDANCE") === "opt_partial";
  const ranged = partial && byKey(fields, "ARRIVAL_SLOT") !== undefined;
  const slots = byKey(fields, "ARRIVAL_SLOT")?.config.options ?? [];
  const from = slotAt(fields, raw, "ARRIVAL_SLOT");
  const to = slotAt(fields, raw, "DEPARTURE_SLOT");
  const comesFirst = !ranged || from === 0;
  const staysLast = !ranged || to === slots.length - 1;
  const bus = (key: string) => byKey(fields, key)?.config.options?.some((option) => option.optionId === "opt_group") ?? false;
  if (bus("TRANSPORT_IN")) {
    // Together there and back on one's own, or the other way round, are both partial attendance.
    expect(offered("TRANSPORT_IN").includes("opt_group")).toBe(comesFirst);
    if (pick("TRANSPORT_IN") !== "opt_car") expect(offered("TRANSPORT_OUT").includes("opt_group")).toBe(staysLast);
  }
  const way = pick("TRANSPORT_IN");
  if (way === "opt_car") expect(byKey(shown, "TRANSPORT_OUT"), "자차로 왔는데 돌아가는 방법을 물음").toBeUndefined();
  // With the church's bus alone, someone who leaves before it does has no way to choose.
  else if (way && (staysLast || !offered("TRANSPORT_IN").includes("opt_own"))) expect(byKey(shown, "TRANSPORT_OUT"), `${way}: 돌아가는 방법을 안 물음`).toBeDefined();
  expect(byKey(shown, "CARPOOL_OFFER") !== undefined).toBe(way === "opt_car");
  if (way !== "opt_car") expect(offered("TRANSPORT_OUT")).not.toContain("opt_car");

  if (ranged && slots[from]?.optionId.split("_")[1] === slots[to]?.optionId.split("_")[1]) {
    expect(byKey(shown, "NO_LODGING"), "자고 가지 않는데 숙박을 물음").toBeUndefined();
  }
  const staff = pick("ROLE") === "opt_staff";
  if (staff) {
    for (const label of labels) expect(label, "교사에게 아이 질문").not.toMatch(/아이|보호자|알레르기|건강|사진|학년|나이/);
  }
  const allergy = shown.find((field) => field.label === "알레르기나 복용약이 있나요?");
  expect(labels.includes("알레르기·복용약")).toBe(allergy ? raw[allergy.fieldId]?.bool === true : false);
  expect(labels.includes("건강 정보 수집·이용에 동의해요")).toBe(labels.includes("알레르기·복용약"));
  const passport = shown.find((field) => field.label === "여권이 있나요?");
  expect(labels.includes("여권 만료일")).toBe(passport ? raw[passport.fieldId]?.bool === true : false);
  // Consents close the form, the 개인정보 one last.
  expect(shown.at(-1)?.presetKey).toBe("CONSENT");
  expect(labels.slice(0, staff || byKey(shown, "ROLE") ? 3 : 2).join()).toMatch(/이름.*전화/);
  expect(toAnswerItems(fields, raw).length).toBeGreaterThan(2);
}

const KINDS: [EventType, number][] = [
  ["RETREAT", 3],
  ["CAMP", 3],
  ["BIBLE_SCHOOL", 3],
  ["VISION_TRIP", 4],
  ["SHORT_TERM_MISSION", 4],
  ["OUTREACH", 1],
  ["WORKSHOP", 2],
  ["OTHER", 2],
];

describe("form examples (#1384)", () => {
  it("has five different examples for every kind, and leaves the day choice out of one day", () => {
    for (const [kind, days] of KINDS) {
      const examples = examplesFor(event(kind, days));
      expect(examples, kind).toHaveLength(5);
      expect(new Set(examples.map((example) => example.name)).size).toBe(5);
      const asked = examples.map((example) => exampleFields(example, event(kind, days)).map((field) => field.label).join("|"));
      expect(new Set(asked).size, `${kind}: 묻는 것이 같은 예시`).toBe(5);
    }
    expect(examplesFor(event("WORKSHOP", 1))).toHaveLength(4);
    for (const example of examplesFor(event("WORKSHOP", 1))) {
      expect(exampleFields(example, event("WORKSHOP", 1)).some((field) => field.presetKey === "ATTENDANCE")).toBe(false);
    }
    // Made before the kind was asked: a 수련회 everywhere else too.
    expect(examplesFor(event(null, 3)).map((example) => example.key)).toEqual(examplesFor(event("RETREAT", 3)).map((example) => example.key));
  });

  it.each([...KINDS, ["RETREAT", 1], ["RETREAT", 2], ["CAMP", 1], ["CAMP", 2]] as [EventType, number][])("reads right however %s of %i days is answered", (kind, days) => {
    for (const example of examplesFor(event(kind, days))) {
      const fields = exampleFields(example, event(kind, days));
      const count = walk(fields, (raw, shown) => {
        try {
          sound(fields, raw, shown);
        } catch (error) {
          const told = shown.map((field) => `${field.label}=${JSON.stringify(raw[field.fieldId])}`).join("\n");
          throw new Error(`${example.name}\n${told}\n${String(error)}`, { cause: error });
        }
      });
      expect(count, example.name).toBeGreaterThan(0);
    }
  });

  it("never leaves a participant without a way to choose, whatever ways the setup offers", () => {
    const trip = event("RETREAT", 2);
    const start = exampleSetup(examplesFor(trip)[0]!, trip);
    const ways = ["groupBus", "worshipShuttle", "car", "publicTransit", "support"] as const;
    for (let set = 1; set < 2 ** ways.length; set += 1) {
      const on = Object.fromEntries(ways.map((way, index) => [way, (set & (2 ** index)) > 0]));
      for (const mode of ["RANGE", "DAYS", "DAY_SLOTS"] as const) {
        const setup = {
          ...start,
          attendance: { ...start.attendance, mode, worshipOnly: mode === "RANGE" },
          transport: { ...start.transport, ...on },
        };
        const fields = generatePreset(setup, trip.startDate!, trip.endDate!, (key) => key, presetWording("RETREAT")).map(
          ({ key, ...rest }, position): FormField => ({ ...rest, fieldId: key, kind: "CUSTOM", systemKey: null, position, hidden: false, presetKey: key, presetActive: true }),
        );
        walk(fields, (raw, shown) => {
          const asked = (key: string) => shown.some((field) => field.presetKey === key);
          const way = raw.TRANSPORT_IN?.optionId;
          expect(asked("TRANSPORT_OUT") && way === "opt_car").toBe(false);
          // 카풀 alone goes both ways by car: there is nothing else to choose.
          if (way === "opt_ride") expect(asked("TRANSPORT_OUT")).toBe(Boolean(on.groupBus || on.worshipShuttle || on.publicTransit || on.support));
          expect(toAnswerItems(fields, raw).length).toBeGreaterThan(0);
        });
      }
    }
  });

  it("asks an adult nothing about health", () => {
    for (const kind of ["RETREAT", "VISION_TRIP", "SHORT_TERM_MISSION", "OUTREACH", "WORKSHOP", "OTHER"] as const) {
      for (const example of examplesFor(event(kind, 3))) {
        expect(exampleFields(example, event(kind, 3)).filter((field) => /알레르기|복용약|건강/.test(field.label))).toEqual([]);
      }
    }
  });

  it.each(KINDS)("makes the form the preview showed for %s", async (kind, days) => {
    await login({ userId: localUsers[0].userId });
    const made = await newEvent(kind, days);
    let form = await createForm(made.eventId);
    // One after the other on the same form: each replaces the one before it whole.
    const examples = examplesFor(made);
    for (const example of [...examples, examples[0]!]) {
      await applyExample(made.eventId, form, example, made, () => undefined);
      form = await getForm(made.eventId, form.formId);
      expect(shape(form.fields), example.name).toEqual(shape(exampleFields(example, made)));
    }
  }, 20_000);
});

async function newEvent(eventType: EventType, days: number): Promise<EventDetail> {
  const { startDate, endDate } = event(eventType, days);
  const made = await createEvent(localSpace.spaceId, {
    name: `${eventType} ${days}`,
    eventType,
    startDate: startDate!,
    endDate: endDate!,
    words: eventKind(eventType).words,
  });
  return getEvent(made.eventId);
}

/** What a participant could tell apart, with ids read as titles. */
function shape(fields: FormField[]) {
  const shown = [...fields].sort((left, right) => left.position - right.position).filter((field) => !field.hidden && field.presetActive !== false);
  const names = new Map<string, string>();
  for (const field of shown) {
    names.set(field.fieldId, field.label);
    for (const option of field.config.options ?? []) if (field.presetKey === null) names.set(option.optionId, option.label);
  }
  const read = (value: unknown) => {
    let text = JSON.stringify(value) ?? "";
    for (const [id, name] of names) text = text.replaceAll(id, name);
    return text;
  };
  return shown.map((field) => ({
    label: field.label,
    description: field.description,
    type: field.answerType,
    required: field.required,
    placeholder: field.config.placeholder ?? null,
    options: (field.config.options ?? []).filter((option) => !option.hidden).map((option) => [option.label, option.group, read(option.showWhen)]),
    showWhen: read(field.showWhen),
  }));
}

