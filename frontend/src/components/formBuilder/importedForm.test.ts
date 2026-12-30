import { describe, expect, it } from "vitest";
import { createEvent, getEvent, type EventType } from "../../api/events";
import { eventKind } from "../../api/eventKinds";
import type { ImportedForm, ImportedQuestion } from "../../api/formImport";
import { createForm, getForm, type FormField } from "../../api/forms";
import { login } from "../../api/session";
import { IMPORTED_FORM } from "../../mocks/fixtures/importedForm";
import { localSpace, localUsers } from "../../mocks/fixtures/seed";
import { applyExample, exampleFields, type ExampleEvent } from "./formExamples";
import { NOTICE_KEY, importRows, importedExample, rowOn } from "./importedForm";

const event = (eventType: EventType, days: number): ExampleEvent => ({
  eventType,
  startDate: "2027-02-25",
  endDate: `2027-02-${24 + days}`,
  dates: null,
  features: [],
  words: eventKind(eventType).words,
});
const RETREAT = event("RETREAT", 3);

const q = (number: number, label: string, rest: Partial<ImportedQuestion> = {}): ImportedQuestion => ({
  number,
  label,
  description: "",
  type: "SHORT_TEXT",
  required: true,
  options: [],
  allowOther: false,
  use: null,
  transport: [],
  when: null,
  ...rest,
});
const form = (...questions: ImportedQuestion[]): ImportedForm => ({ notice: "", questions });
const fieldsOf = (old: ImportedForm, on = RETREAT, off: string[] = []) => exampleFields(importedExample(old, new Set(off), on), on);
const byLabel = (fields: FormField[], label: string) => fields.find((field) => field.label === label);

describe("쓰던 구글 폼 옮기기 (DEC-175)", () => {
  it("puts the app's own questions in place of the ones that ask the same, and keeps the rest", () => {
    const fields = fieldsOf(IMPORTED_FORM);
    const presets = fields.map((field) => field.presetKey ?? field.systemKey);
    expect(presets).toEqual(expect.arrayContaining(["NAME", "PHONE", "COHORT", "GENDER", "MIDDLE_GROUP", "ATTENDANCE", "ARRIVAL_SLOT", "TRANSPORT_IN", "CONSENT"]));
    expect(presets).not.toContain("NO_LODGING");
    expect(byLabel(fields, "연락처")?.systemKey).toBe("PHONE");
    // One 새가족 only where the old list had it.
    expect(byLabel(fields, "셀")?.config.options?.map((option) => option.label)).toEqual(["1셀", "2셀", "3셀", "4셀"]);
    expect(byLabel(fields, "듣고 싶은 선택 특강")?.answerType).toBe("MULTI_CHOICE");
    const first = byLabel(fields, "우리 교회 수련회는 처음이신가요?")!;
    expect(byLabel(fields, "누구 소개로 오셨나요?")?.showWhen).toEqual({ fieldId: first.fieldId, equals: true });
    expect(fields.map((field) => field.label)).not.toContain("부분 참석이면 언제 오고 언제 가시나요?");
    expect(fields.at(-1)?.presetKey).toBe("CONSENT");
  });

  it("asks 이름, 전화 and 개인정보 동의 even when the captures left them out", () => {
    const rows = importRows(form(q(1, "티셔츠")), RETREAT);
    expect(rows.map((row) => [row.title, row.fixed])).toEqual([["이름", true], ["전화", true], ["티셔츠", false], ["개인정보 동의", true]]);
    expect(fieldsOf(form(q(1, "티셔츠"))).map((field) => field.label)).toEqual(["이름", "전화", "티셔츠", "개인정보 수집·이용에 동의해요"]);
  });

  it("keeps the condition on several answers, and goes with the question that opens it", () => {
    const old = form(
      q(1, "직분", { type: "DROPDOWN", options: ["학생", "교사", "간사"] }),
      q(2, "맡은 반", { when: { question: 1, answers: ["교사", "간사"] } }),
      q(3, "셀", { type: "DROPDOWN", options: ["1셀", "새 가족"], use: "UNIT" }),
      q(4, "소개한 사람", { when: { question: 3, answers: ["새 가족"] } }),
    );
    const fields = fieldsOf(old);
    const role = byLabel(fields, "직분")!;
    expect(byLabel(fields, "맡은 반")?.showWhen).toEqual({ fieldId: role.fieldId, optionIds: role.config.options!.slice(1).map((option) => option.optionId) });
    expect(byLabel(fields, "셀")?.config.options?.map((option) => option.label)).toEqual(["1셀", "새가족"]);
    expect(byLabel(fields, "소개한 사람")?.showWhen).toMatchObject({ optionIds: ["opt_newcomer"] });

    const rows = importRows(old, RETREAT);
    expect(rowOn(rows.find((row) => row.title === "맡은 반")!, rows, new Set(["1"]))).toBe(false);
    expect(fieldsOf(old, RETREAT, ["1"]).map((field) => field.label)).not.toContain("맡은 반");
  });

  it("asks a question everyone, and no longer requires it, when its condition cannot be kept", () => {
    const fields = fieldsOf(
      form(
        q(1, "성별", { type: "SINGLE_CHOICE", options: ["형제", "자매"], use: "GENDER" }),
        q(2, "군 복무", { when: { question: 1, answers: ["형제"] } }),
        q(3, "선택", { type: "DROPDOWN", options: ["가", "나"] }),
        q(4, "선택", { type: "DROPDOWN", options: ["가", "나"] }),
        q(5, "이유", { when: { question: 4, answers: ["나"] } }),
      ),
    );
    for (const label of ["군 복무", "이유"]) expect(byLabel(fields, label)).toMatchObject({ showWhen: null, required: false });
  });

  it("leaves as they were the questions this event's form has no place for", () => {
    const old = form(
      q(1, "소속", { type: "DROPDOWN", options: ["1셀", "2셀"], use: "UNIT" }),
      q(2, "언제 오시나요?", { use: "ATTENDANCE" }),
      q(3, "주무시고 가시나요?", { type: "YES_NO", use: "LODGING" }),
    );
    // 워크숍 asks the days, so one day has none to choose.
    const titles = importRows(old, event("WORKSHOP", 1)).map((row) => row.title);
    expect(titles).toEqual(["이름", "전화", "소속", "언제 오시나요?", "주무시고 가시나요?", "개인정보 동의"]);
    expect(importRows(old, RETREAT).map((row) => row.title)).toEqual(["이름", "전화", "소속", "참석 일정", "숙박", "개인정보 동의"]);
  });

  it.each([["RETREAT", 3], ["BIBLE_SCHOOL", 2], ["VISION_TRIP", 4], ["WORKSHOP", 1], ["OTHER", 1]] as [EventType, number][])(
    "saves the form the preview showed for %s",
    async (kind, days) => {
      await login({ userId: localUsers[0].userId });
      const { startDate, endDate } = event(kind, days);
      const made = await getEvent(
        (await createEvent(localSpace.spaceId, { name: `옮기기 ${kind}`, eventType: kind, startDate: startDate!, endDate: endDate!, words: eventKind(kind).words })).eventId,
      );
      const empty = await createForm(made.eventId);
      const example = importedExample(IMPORTED_FORM, new Set(), made);
      await applyExample(made.eventId, empty, example, made, () => undefined);
      const saved = await getForm(made.eventId, empty.formId);
      const shown = [...saved.fields].sort((a, b) => a.position - b.position).filter((field) => !field.hidden && field.presetActive !== false);
      const told = (fields: FormField[]) => fields.map((field) => [field.label, field.answerType, field.required, field.showWhen !== null]);
      expect(told(shown)).toEqual(told(exampleFields(example, made)));
      expect(saved.startNotice).toBe(IMPORTED_FORM.notice);

      // Without the notice picked, the one on the form stays.
      await applyExample(made.eventId, saved, importedExample({ ...IMPORTED_FORM, notice: "다른 안내" }, new Set([NOTICE_KEY]), made), made, () => undefined);
      expect((await getForm(made.eventId, empty.formId)).startNotice).toBe(IMPORTED_FORM.notice);
    },
    20_000,
  );
});
